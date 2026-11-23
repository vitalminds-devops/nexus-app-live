"use client";

import { JOB_ORDER_STATUS_LABEL } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, selectClass } from "@/components/customer-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { fromLocalInput, fullName, nowLocalInput } from "@/lib/format";
import type { AllowedTransition, Crew, JobOrderSummary, Plan } from "@/lib/types";

/** The inputs a rule may require (`requires` from GET /job-orders/:id/transitions), in the order the dialog shows them. */
const TEXT_FIELDS = {
  accountNumber: "Customer account number",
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
export function TransitionDialog({ jo, transition, onClose }: { jo: JobOrderSummary & { planId?: string | null }; transition: AllowedTransition; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState("");
  const needs = (field: string) => transition.requires.includes(field);
  const unsupported = transition.requires.filter((r) => !SUPPORTED.has(r));
  const dispatching = transition.to === "DISPATCHED";
  // Confirmation needs a schedule unless the JO already has one or is an instant install (0002).
  const askSchedule = needs("installationSchedule") || (transition.to === "FOR_DISPATCH" && !jo.instantInstall);
  // Activation and resolution fall back to the completion already recorded (e.g. at FOC Installed).
  const askCompleted = needs("completedAt") || transition.to === "ACTIVATED" || transition.to === "RESOLVED";
  const destructive = transition.to === "CANCELLED" || transition.to === "BLACKLISTED";

  const crews = useQuery({ queryKey: ["crews"], queryFn: () => api<Crew[]>("GET", "/crews"), enabled: dispatching });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plan[]>("GET", "/plans"), enabled: needs("planId") });

  const save = useMutation({
    mutationFn: (body: object) => api("POST", `/job-orders/${jo.id}/transitions`, body),
    onSuccess: () => {
      toast.success(`${jo.joNumber}: ${JOB_ORDER_STATUS_LABEL[transition.to]}`);
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      void qc.invalidateQueries({ queryKey: ["job-order", jo.id] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["dispatches"] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not move the job order"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || undefined;
    const port = text("napPortNumber");
    save.mutate({
      to: transition.to,
      note: text("note"),
      ...Object.fromEntries(Object.keys(TEXT_FIELDS).map((k) => [k, text(k)])),
      ...Object.fromEntries(Object.keys(DATE_FIELDS).map((k) => [k, fromLocalInput(text(k) ?? "")])),
      napPortNumber: port === undefined ? undefined : Number(port),
      planId: text("planId"),
      qualityEvaluation: text("qualityEvaluation"),
      qualityItems: quality === "SUBSTANDARD" ? text("qualityItems")?.split("\n").map((s) => s.trim()).filter(Boolean) : undefined,
      crewId: text("crewId"),
      dispatchedAt: fromLocalInput(text("dispatchedAt") ?? ""),
      remarks: text("remarks"),
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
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
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {dispatching && (
              <>
                <Field label="Crew" htmlFor="crewId">
                  <select id="crewId" name="crewId" defaultValue="" className={selectClass}>
                    <option value="">No crew yet (future dispatch day only)</option>
                    {crews.data?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {fullName(c.leader)} + {c.members.length}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Dispatch day and time" htmlFor="dispatchedAt">
                  <Input id="dispatchedAt" name="dispatchedAt" type="datetime-local" defaultValue={nowLocalInput()} required />
                </Field>
                <p className="text-xs text-muted-foreground">A crew with a leader and members is required when the dispatch day is today or earlier.</p>
              </>
            )}
            {askSchedule && (
              <Field label="Installation schedule" htmlFor="installationSchedule">
                <Input id="installationSchedule" name="installationSchedule" type="datetime-local" required={needs("installationSchedule") || !jo.installationSchedule} />
              </Field>
            )}
            {askCompleted && (
              <Field label={needs("completedAt") ? "Completed" : "Completed (if not recorded yet)"} htmlFor="completedAt">
                <Input id="completedAt" name="completedAt" type="datetime-local" required={needs("completedAt")} />
              </Field>
            )}
            {needs("planId") && (
              <Field label="Plan installed" htmlFor="planId">
                <select id="planId" name="planId" required defaultValue={jo.planId ?? ""} className={selectClass}>
                  <option value="" disabled>
                    Choose a plan
                  </option>
                  {plans.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.family} · {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {needs("qualityEvaluation") && (
              <>
                <Field label="Quality evaluation" htmlFor="qualityEvaluation">
                  <select id="qualityEvaluation" name="qualityEvaluation" required value={quality} onChange={(e) => setQuality(e.target.value)} className={selectClass}>
                    <option value="" disabled>
                      Choose
                    </option>
                    <option value="STANDARD">Standard</option>
                    <option value="SUBSTANDARD">Substandard</option>
                  </select>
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
            {(["modemSerialNumber", "bundleBoxSerialNumber", "convergeJoNumber", "accountNumber"] as const)
              .filter(needs)
              .map((k) => (
                <Field key={k} label={TEXT_FIELDS[k]} htmlFor={k}>
                  <Input id={k} name={k} required maxLength={k.endsWith("SerialNumber") ? 100 : 50} />
                </Field>
              ))}
            {needs("activatedAt") && (
              <Field label={DATE_FIELDS.activatedAt} htmlFor="activatedAt">
                <Input id="activatedAt" name="activatedAt" type="datetime-local" required />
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
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {!unsupported.length && (
            <Button type="submit" form="transition-form" variant={destructive ? "destructive" : "default"} disabled={save.isPending}>
              {save.isPending ? "Saving…" : `Move to ${JOB_ORDER_STATUS_LABEL[transition.to]}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
