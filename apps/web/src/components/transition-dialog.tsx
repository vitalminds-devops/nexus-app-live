"use client";

import { JOB_ORDER_STATUS_LABEL } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { DateTimePicker } from "@/components/date-picker";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { fromLocalInput, fullName, nowLocalInput } from "@/lib/format";
import type { AllowedTransition, Crew, JobOrderSummary, Plan } from "@/lib/types";

/** The inputs a rule may require (`requires` from GET /job-orders/:id/transitions), in the order the dialog shows them. */
const TEXT_FIELDS = {
  accountNumber: "Customer account number",
  orderNumber: "Order number",
  napCode: "NAP code",
  modemSerialNumber: "Modem serial number",
  bundleBoxSerialNumber: "Bundle box serial number",
  convergeJoNumber: "Converge JO number",
} as const;
const DATE_FIELDS = { completedAt: "Completed", activatedAt: "Activated", installationSchedule: "Installation schedule" } as const;
const SUPPORTED = new Set<string>([...Object.keys(TEXT_FIELDS), ...Object.keys(DATE_FIELDS), "napPortNumber", "planId", "qualityEvaluation", "note"]);

/**
 * Moves a job order to `transition.to` (0002). The server owns the rules: this dialog shows the fields the move
 * requires and posts them; anything it rejects (date order, crew for today's dispatch, …) comes back as the error.
 */
export function TransitionDialog({ jo, transition, onClose, fallbackFocus }: {
  jo: JobOrderSummary & { planId?: string | null };
  transition: AllowedTransition;
  onClose: () => void;
  /** Where focus goes when the opener has gone (the move took the row out of its list). */
  fallbackFocus?: () => HTMLElement | null | undefined;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Opened from a menu item, without a Trigger.
  const returnFocus = useReturnFocus(fallbackFocus);
  // Set synchronously: repeated submits in one frame would all see isPending false.
  const saving = useRef(false);
  const [fieldOutcome] = useState(jo.status === "DISPATCHED");
  const [expectedDispatchId] = useState(jo.openDispatchId);
  const [quality, setQuality] = useState("");
  // Dispatch crew: the leader is picked first (it brings its crew), then who of the crew goes out, then the driver.
  const [crewId, setCrewId] = useState("");
  const [members, setMembers] = useState<Set<string>>(new Set());
  const [driverId, setDriverId] = useState("");
  const needs = (field: string) => transition.requires.includes(field);
  const unsupported = transition.requires.filter((r) => !SUPPORTED.has(r));
  const dispatching = transition.to === "DISPATCHED";
  // Confirmation needs a schedule unless the JO already has one or is an instant install (0002).
  const askSchedule = needs("installationSchedule") || (transition.to === "FOR_DISPATCH" && !jo.instantInstall);
  // Activation and resolution fall back to the completion already recorded (e.g. at FOC Installed).
  const askCompleted = needs("completedAt") || transition.to === "ACTIVATED" || transition.to === "RESOLVED";
  const destructive = transition.to === "CANCELLED" || transition.to === "BLACKLISTED";

  const crews = useQuery({ queryKey: ["crews"], queryFn: () => api<Crew[]>("GET", "/crews"), enabled: dispatching });
  const leaders = crews.data?.filter((c) => c.leader) ?? [];
  const crew = leaders.find((c) => c.id === crewId);
  const crewMembers = crew?.members.map((m) => m.user).filter((u) => u.id !== crew.leaderId) ?? [];
  // The driver is the leader, one of the members going out, or the crew's own driver.
  const drivers = crew
    ? [crew.leader!, ...crewMembers.filter((u) => members.has(u.id)), ...(crew.driver && crew.driver.id !== crew.leaderId && !crewMembers.some((u) => u.id === crew.driver!.id) ? [crew.driver] : [])]
    : [];

  function pickLeader(id: string) {
    const c = leaders.find((x) => x.id === id);
    setCrewId(id);
    setMembers(new Set(c?.members.map((m) => m.user.id).filter((u) => u !== c.leaderId)));
    setDriverId(c?.driverId ?? "");
  }

  function toggleMember(id: string, on: boolean) {
    setMembers((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
    if (!on && driverId === id) setDriverId("");
  }

  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plan[]>("GET", "/plans"), enabled: needs("planId") });

  const save = useMutation({
    mutationFn: (body: object) => api("POST", `/job-orders/${jo.id}/transitions`, body),
    onSuccess: async () => {
      toast.success(`${jo.joNumber}: ${JOB_ORDER_STATUS_LABEL[transition.to]}`);
      // Close once the lists are fresh: a row that left its list then has no button to return focus to, and the fallback finds its neighbour.
      // shortcut: waits at most 2 s, then closes anyway (the move is saved); a slower refresh can still drop focus.
      await Promise.race([
        Promise.all([
          qc.invalidateQueries({ queryKey: ["job-orders"] }),
          qc.invalidateQueries({ queryKey: ["job-order", jo.id] }),
          qc.invalidateQueries({ queryKey: ["leads"] }),
          qc.invalidateQueries({ queryKey: ["dispatches"] }),
        ]),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not move the job order"),
    onSettled: () => {
      saving.current = false;
    },
  });
  // The submit button was disabled while saving, which drops focus: put it on the refusal, inside the dialog.
  useEffect(() => {
    if (error && !save.isPending) errorRef.current?.focus();
  }, [error, save.isPending]);
  const dismiss = (open: boolean) => !open && !save.isPending && onClose();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    if (fieldOutcome && !expectedDispatchId) {
      setError("There is no open dispatch attempt. Reload the job order before recording an outcome.");
      return;
    }
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || undefined;
    // The day pickers have no native `required`: name an empty required one here, before the server refuses it.
    const missing = [
      askSchedule && (needs("installationSchedule") || !jo.installationSchedule) && !text("installationSchedule") && "Installation schedule",
      askCompleted && needs("completedAt") && !text("completedAt") && "Completed",
      needs("activatedAt") && !text("activatedAt") && DATE_FIELDS.activatedAt,
    ].find(Boolean);
    if (missing) {
      setError(`Choose the ${String(missing).toLowerCase()} day and time.`);
      return;
    }
    const port = text("napPortNumber");
    saving.current = true;
    save.mutate({
      to: transition.to,
      expectedDispatchId: fieldOutcome ? expectedDispatchId : undefined,
      note: text("note"),
      ...Object.fromEntries(Object.keys(TEXT_FIELDS).map((k) => [k, text(k)])),
      ...Object.fromEntries(Object.keys(DATE_FIELDS).map((k) => [k, fromLocalInput(text(k) ?? "")])),
      napPortNumber: port === undefined ? undefined : Number(port),
      planId: text("planId"),
      qualityEvaluation: text("qualityEvaluation"),
      qualityItems: quality === "SUBSTANDARD" ? text("qualityItems")?.split("\n").map((s) => s.trim()).filter(Boolean) : undefined,
      ...(dispatching && crew ? { crewId: crew.id, leaderId: crew.leaderId, memberIds: [...members], driverId: driverId || null } : {}),
      dispatchedAt: fromLocalInput(text("dispatchedAt") ?? ""),
      remarks: text("remarks"),
    });
  }

  return (
    <Dialog open onOpenChange={dismiss}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" {...returnFocus}>
        <DialogHeader>
          <DialogTitle>
            {jo.joNumber} → {JOB_ORDER_STATUS_LABEL[transition.to]}
          </DialogTitle>
          <DialogDescription>
            {fullName(jo.customer)} · now {JOB_ORDER_STATUS_LABEL[jo.status]}
          </DialogDescription>
        </DialogHeader>
        {unsupported.length ? (
          <Alert>
            <AlertDescription>This move needs {unsupported.join(", ")}, which this screen does not collect yet.</AlertDescription>
          </Alert>
        ) : (
          <form id="transition-form" onSubmit={submit} className="space-y-4">
            {error && (
              <Alert ref={errorRef} tabIndex={-1} variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {dispatching && crews.isError && (
              <Alert variant="destructive">
                <AlertTitle>Could not load the crews</AlertTitle>
                <AlertDescription>
                  {crews.error.message}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      // Retry leaves with the alert: keep focus in the form.
                      document.getElementById("leaderId")?.focus();
                      void crews.refetch();
                    }}
                  >
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {dispatching && (
              <>
                <Field label="Leader" htmlFor="leaderId">
                  <NativeSelect id="leaderId" value={crewId} onChange={(e) => pickLeader(e.target.value)} className="w-full!">
                    <NativeSelectOption value="">No crew yet (future dispatch day only)</NativeSelectOption>
                    {leaders.map((c) => (
                      <NativeSelectOption key={c.id} value={c.id}>
                        {fullName(c.leader!)} · {c.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                {crew && (
                  <>
                    <fieldset className="space-y-2">
                      <legend className="mb-2 text-sm font-medium">Members going out</legend>
                      {crewMembers.length === 0 && <p className="text-sm text-muted-foreground">This crew has no members besides the leader.</p>}
                      <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
                        {crewMembers.map((u) => (
                          <Label key={u.id} className="flex items-center gap-2 text-sm font-normal">
                            <Checkbox checked={members.has(u.id)} onCheckedChange={(v) => toggleMember(u.id, v === true)} />
                            {fullName(u)}
                          </Label>
                        ))}
                      </div>
                    </fieldset>
                    <Field label="Driver" htmlFor="driverId">
                      <NativeSelect id="driverId" value={driverId} onChange={(e) => setDriverId(e.target.value)} className="w-full!">
                        <NativeSelectOption value="">No driver</NativeSelectOption>
                        {drivers.map((u) => (
                          <NativeSelectOption key={u.id} value={u.id}>
                            {fullName(u)}
                            {u.id === crew.leaderId ? " (leader)" : ""}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </Field>
                  </>
                )}
                <Field label="Dispatch day and time" htmlFor="dispatchedAt">
                  <DateTimePicker id="dispatchedAt" name="dispatchedAt" defaultValue={nowLocalInput()} />
                </Field>
                <p className="text-xs text-muted-foreground">A crew with a leader and members is required when the dispatch day is today or earlier.</p>
              </>
            )}
            {askSchedule && (
              <Field label="Installation schedule" htmlFor="installationSchedule">
                <DateTimePicker id="installationSchedule" name="installationSchedule" clearable={!(needs("installationSchedule") || !jo.installationSchedule)} />
              </Field>
            )}
            {askCompleted && (
              <Field label={needs("completedAt") ? "Completed" : "Completed (if not recorded yet)"} htmlFor="completedAt">
                <DateTimePicker id="completedAt" name="completedAt" clearable={!needs("completedAt")} />
              </Field>
            )}
            {needs("planId") && (
              <Field label="Plan installed" htmlFor="planId">
                <NativeSelect id="planId" name="planId" required defaultValue={jo.planId ?? ""} className="w-full!">
                  <NativeSelectOption value="" disabled>
                    Choose a plan
                  </NativeSelectOption>
                  {plans.data?.map((p) => (
                    <NativeSelectOption key={p.id} value={p.id}>
                      {p.family} · {p.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
            {needs("qualityEvaluation") && (
              <>
                <Field label="Quality evaluation" htmlFor="qualityEvaluation">
                  <NativeSelect id="qualityEvaluation" name="qualityEvaluation" required value={quality} onChange={(e) => setQuality(e.target.value)} className="w-full!">
                    <NativeSelectOption value="" disabled>
                      Choose
                    </NativeSelectOption>
                    <NativeSelectOption value="STANDARD">Standard</NativeSelectOption>
                    <NativeSelectOption value="SUBSTANDARD">Substandard</NativeSelectOption>
                  </NativeSelect>
                </Field>
                {quality === "SUBSTANDARD" && (
                  <Field label="Substandard items (one per line)" htmlFor="qualityItems">
                    <Textarea id="qualityItems" name="qualityItems" required rows={3} />
                  </Field>
                )}
              </>
            )}
            {(needs("napCode") || needs("napPortNumber")) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {needs("napCode") && (
                  <Field label={TEXT_FIELDS.napCode} htmlFor="napCode">
                    <Input id="napCode" name="napCode" required maxLength={50} />
                  </Field>
                )}
                {needs("napPortNumber") && (
                  <Field label="NAP port" htmlFor="napPortNumber">
                    <Input id="napPortNumber" name="napPortNumber" type="number" min={0} required />
                  </Field>
                )}
              </div>
            )}
            {(["modemSerialNumber", "bundleBoxSerialNumber", "convergeJoNumber", "accountNumber", "orderNumber"] as const)
              .filter(needs)
              .map((k) => (
                <Field key={k} label={TEXT_FIELDS[k]} htmlFor={k}>
                  <Input id={k} name={k} required maxLength={k.endsWith("SerialNumber") ? 100 : 50} />
                </Field>
              ))}
            {needs("activatedAt") && (
              <Field label={DATE_FIELDS.activatedAt} htmlFor="activatedAt">
                <DateTimePicker id="activatedAt" name="activatedAt" />
              </Field>
            )}
            {dispatching ? (
              <Field label="Remarks (optional)" htmlFor="remarks">
                <Textarea id="remarks" name="remarks" maxLength={2000} rows={2} />
              </Field>
            ) : (
              <Field label={needs("note") ? "Reason (required)" : "Note (optional)"} htmlFor="note">
                <Textarea id="note" name="note" required={needs("note")} maxLength={2000} rows={3} />
              </Field>
            )}
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          {!unsupported.length && (
            // Until the crews load (or when the read failed) only "No crew yet" is offered: don't let that pass for a choice.
            <Button type="submit" form="transition-form" variant={destructive ? "destructive" : "default"} disabled={save.isPending || (dispatching && !crews.data)}>
              {save.isPending ? "Saving…" : `Move to ${JOB_ORDER_STATUS_LABEL[transition.to]}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
