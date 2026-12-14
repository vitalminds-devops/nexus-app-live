"use client";

import { CALL_STATUS_LABEL, CALL_STATUSES, JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, SERIAL_STATUS_LABEL, type CallStatus, type SerialStatus } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, PackageCheck, PhoneCall, Trash2, Upload } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ChangeDispatchCrewDialog } from "@/components/change-dispatch-crew-dialog";
import { Field } from "@/components/customer-form";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { invalidateUsage } from "@/components/warehouse/undo-usage";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { date, dateTime, fromLocalInput, fullName, nowLocalInput, toLocalInput } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { ContactAttempt, DispatchAttempt, FileMeta, JobOrderDetail, ModemPullOut } from "@/lib/types";
import { useDebounced, useRefs } from "@/lib/warehouse";

// Same limit as the API (MAX_UPLOAD_BYTES); checked here so a large photo fails before it uploads.
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** Loading, error with retry, or the empty line; children once there is data. */
function Loaded<T>({ query, empty, children }: { query: { data?: T[]; isError: boolean; error: unknown; refetch: () => unknown }; empty: string; children: (rows: T[]) => ReactNode }) {
  if (query.isError)
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {query.error instanceof Error ? query.error.message : "Could not load this tab."}
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </p>
    );
  if (!query.data) return <Skeleton className="h-20 w-full" />;
  if (!query.data.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return children(query.data);
}

/** Every dispatch attempt, newest first: day, crew snapshot, how it ended and the remarks. */
export function DispatchAttempts({ jo }: { jo: JobOrderDetail }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [editing, setEditing] = useState<string | null>(null);
  const canChangeCrew = jo.status === "DISPATCHED" && can(me, "DISPATCH", "U");
  const dispatches = useQuery({ queryKey: ["job-order", jo.id, "dispatches"], queryFn: () => api<DispatchAttempt[]>("GET", `/job-orders/${jo.id}/dispatches`) });

  return (
    <Loaded query={dispatches} empty="Not dispatched yet.">
      {(rows) => (
        <ol className="space-y-3">
          {rows.toReversed().map((d, i) => {
            const crew = [d.leader && `Leader ${fullName(d.leader)}`, d.driver && `Driver ${fullName(d.driver)}`, ...d.members.map((m) => fullName(m.user))].filter(Boolean).join(" · ");
            return (
              <li key={d.id} className="rounded-lg border p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">
                      Attempt {rows.length - i} · {d.crew?.name ?? "No crew"}
                    </div>
                    {/* dispatchDate is a calendar day: format it in UTC so it doesn't shift a day. */}
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      For {date(d.dispatchDate, "UTC")} · dispatched {dateTime(d.dispatchedAt, tz)}
                    </div>
                  </div>
                  {d.statusAtEnd ? (
                    <StatusBadge tone={JOB_ORDER_STATUS_TONE[d.statusAtEnd]}>{JOB_ORDER_STATUS_LABEL[d.statusAtEnd]}</StatusBadge>
                  ) : (
                    <StatusBadge tone="info">In progress</StatusBadge>
                  )}
                </div>
                {crew && <p className="mt-2 text-muted-foreground">{crew}</p>}
                {d.endedAt && <p className="mt-1 text-xs text-muted-foreground">Ended {dateTime(d.endedAt, tz)}</p>}
                {d.remarkClassifications.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Remark classifications">
                    {d.remarkClassifications.map(({ classification: c }) => (
                      <li key={c.id} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                        {c.name}
                      </li>
                    ))}
                  </ul>
                )}
                {d.remarks && <p className="mt-2 rounded-md bg-muted px-3 py-2">{d.remarks}</p>}
                {canChangeCrew && !d.statusAtEnd && (
                  <Button variant="outline" size="sm" className="mt-3" onClick={() => setEditing(d.id)}>Change crew</Button>
                )}
                {editing === d.id && <ChangeDispatchCrewDialog jobOrderId={jo.id} tenantId={jo.tenantId} attempt={d} onClose={() => setEditing(null)} />}
              </li>
            );
          })}
        </ol>
      )}
    </Loaded>
  );
}

/** Calls to the customer, newest first, and Log a call (append-only; the caller is the author on the server). */
export function ContactAttempts({ jo }: { jo: JobOrderDetail }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [logging, setLogging] = useState(false);
  const attempts = useQuery({ queryKey: ["job-order", jo.id, "contact-attempts"], queryFn: () => api<ContactAttempt[]>("GET", `/job-orders/${jo.id}/contact-attempts`) });

  return (
    <div className="space-y-4">
      {can(me, "CONTACT_ATTEMPTS", "C") && (
        <Button variant="outline" size="sm" onClick={() => setLogging(true)}>
          <PhoneCall /> Log a call
        </Button>
      )}
      <Loaded query={attempts} empty="No calls logged.">
        {(rows) => (
          <ol className="divide-y text-sm">
            {rows.toReversed().map((a) => (
              <li key={a.id} className="space-y-1 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    {dateTime(a.startedAt, tz)}
                    {a.endedAt && ` – ${dateTime(a.endedAt, tz)}`} · {fullName(a.createdBy)}
                  </span>
                  <StatusBadge tone={a.callStatus === "CONTACTED" ? "success" : "warning"}>{CALL_STATUS_LABEL[a.callStatus]}</StatusBadge>
                </div>
                {a.remarks && <p>{a.remarks}</p>}
              </li>
            ))}
          </ol>
        )}
      </Loaded>
      <Dialog open={logging} onOpenChange={setLogging}>
        <DialogContent>{logging && <LogCallForm jo={jo} onDone={() => setLogging(false)} />}</DialogContent>
      </Dialog>
    </div>
  );
}

function LogCallForm({ jo, onDone }: { jo: JobOrderDetail; onDone: () => void }) {
  const qc = useQueryClient();
  const [callStatus, setCallStatus] = useState<CallStatus | "">("");
  const [startedAt, setStartedAt] = useState(nowLocalInput);
  const [endedAt, setEndedAt] = useState("");
  const [remarks, setRemarks] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api("POST", `/job-orders/${jo.id}/contact-attempts`, {
        callStatus,
        startedAt: fromLocalInput(startedAt),
        endedAt: fromLocalInput(endedAt),
        remarks: remarks.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Call logged");
      void qc.invalidateQueries({ queryKey: ["job-order", jo.id, "contact-attempts"] });
      onDone();
    },
    onError: (e) => toast.error(errorText(e, "Could not log the call")),
  });
  const endsEarly = !!endedAt && !!startedAt && endedAt < startedAt;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (callStatus && startedAt && !endsEarly) save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Log a call</DialogTitle>
        <DialogDescription>
          {jo.joNumber} · {fullName(jo.customer)}
        </DialogDescription>
      </DialogHeader>
      <Field label="Result" htmlFor="call-status">
        <NativeSelect id="call-status" required className="w-full!" value={callStatus} onChange={(e) => setCallStatus(e.target.value as CallStatus)}>
          <NativeSelectOption value="">Choose…</NativeSelectOption>
          {CALL_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {CALL_STATUS_LABEL[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Started" htmlFor="call-started">
          <Input id="call-started" type="datetime-local" required value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />
        </Field>
        <Field label="Ended (optional)" htmlFor="call-ended">
          <Input id="call-ended" type="datetime-local" value={endedAt} min={startedAt} onChange={(e) => setEndedAt(e.target.value)} aria-invalid={endsEarly} />
        </Field>
      </div>
      {endsEarly && (
        <p role="alert" className="text-sm text-destructive">
          The call can&apos;t end before it started.
        </p>
      )}
      <Field label="Remarks" htmlFor="call-remarks">
        <Textarea id="call-remarks" maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!callStatus || !startedAt || endsEarly || save.isPending}>
          Log call
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Field evidence on the job order (0006): JPEG, PNG or PDF, served only through the authenticated endpoint.
 * Staff with JOB_ORDERS U upload and remove; technicians upload through their own route and can't remove (0003).
 */
export function JobOrderAttachments({ jo }: { jo: JobOrderDetail }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const [removing, setRemoving] = useState<FileMeta | null>(null);
  const removeError = useRef<HTMLDivElement>(null);
  // Set synchronously: a second click in the same frame would see isPending false.
  const removingNow = useRef(false);
  // Back to Remove on Cancel; to Upload once the file and its button are gone.
  const returnFocus = useReturnFocus(() => uploadButton.current);
  const key = ["job-order", jo.id, "attachments"];
  const files = useQuery({ queryKey: key, queryFn: () => api<FileMeta[]>("GET", `/job-orders/${jo.id}/attachments`) });
  const editable = can(me, "JOB_ORDERS", "U");
  const field = !editable && can(me, "TECHNICIAN_PORTAL", "C");

  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.set("file", file);
      return api<FileMeta>("POST", field ? `/technician/job-orders/${jo.id}/attachments` : `/job-orders/${jo.id}/attachments`, body);
    },
    onSuccess: () => {
      toast.success("File uploaded");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(errorText(e, "Upload failed")),
  });
  const remove = useMutation({
    mutationFn: (fileId: string) => api("DELETE", `/job-orders/${jo.id}/attachments/${fileId}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: key });
      setRemoving(null);
    },
    // Remove was disabled while saving, which drops focus: put it on the refusal, inside the dialog.
    onError: () => requestAnimationFrame(() => removeError.current?.focus()),
    onSettled: () => {
      removingNow.current = false;
    },
  });

  return (
    <div className="space-y-4">
      {(editable || field) && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            className="hidden"
            aria-label="Attachment file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > MAX_UPLOAD_BYTES) toast.error("The file is larger than 10 MB");
              else upload.mutate(file);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button ref={uploadButton} variant="outline" size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
              <Upload /> {upload.isPending ? "Uploading…" : "Upload"}
            </Button>
            <span className="text-xs text-muted-foreground">JPEG, PNG or PDF, up to 10 MB</span>
          </div>
        </>
      )}
      <Loaded query={files} empty="No attachments.">
        {(rows) => (
          <ul className="divide-y text-sm">
            {rows.map((f) => (
              <li key={f.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate font-medium">{f.originalName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{date(f.createdAt, tz)}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`Download ${f.originalName}`}
                  onClick={() => downloadFile(`/job-orders/${jo.id}/attachments/${f.id}`, f.originalName).catch(() => toast.error("Download failed"))}
                >
                  <Download />
                </Button>
                {editable && (
                  <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove ${f.originalName}`}
                    onClick={() => {
                      remove.reset();
                      setRemoving(f);
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      {/* Removal hides the file from the job order (soft delete, 0006) and there is no restore screen, so it is confirmed. */}
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}>
        <AlertDialogContent {...returnFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.originalName}?</AlertDialogTitle>
            <AlertDialogDescription>The file is removed from {jo.joNumber}. Upload it again if it is still needed.</AlertDialogDescription>
          </AlertDialogHeader>
          {remove.isError && (
            <Alert ref={removeError} tabIndex={-1} variant="destructive">
              <AlertDescription>{errorText(remove.error, "Could not remove the file.")}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (!removing || removingNow.current) return;
                removingNow.current = true;
                remove.mutate(removing.id);
              }}
            >
              {remove.isPending ? "Removing…" : "Remove"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The pull-out record of a MODEM_PULL_OUT job order. Once the warehouse receives the unit, its serial is fixed. */
export function ModemPullOutRecord({ jo }: { jo: JobOrderDetail }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [editing, setEditing] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const record = useQuery({ queryKey: ["job-order", jo.id, "modem-pull-out"], queryFn: () => api<ModemPullOut | null>("GET", `/job-orders/${jo.id}/modem-pull-out`) });

  if (record.isError)
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {record.error instanceof Error ? record.error.message : "Could not load the pull-out."}
        <Button variant="outline" size="sm" onClick={() => void record.refetch()}>
          Retry
        </Button>
      </p>
    );
  if (record.isPending) return <Skeleton className="h-20 w-full" />;

  const r = record.data;
  const rows: [string, string][] = [
    ["Modem serial", r?.serialNumber ?? "—"],
    ["Modem condition", r?.modemCondition ?? "—"],
    ["Visited", r?.visitedAt ? dateTime(r.visitedAt, tz) : "—"],
    ["Special instruction", r?.specialInstruction ?? "—"],
    ["Remarks", r?.remarks ?? "—"],
  ];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {r?.receivedAt
          ? `Received in the warehouse ${dateTime(r.receivedAt, tz)}.`
          : jo.status === "RESOLVED"
            ? "Not received in the warehouse yet."
            : "Not received in the warehouse yet. The unit can be received once the job order is resolved."}
      </p>
      <dl className="divide-y text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right font-medium break-words whitespace-pre-line">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        {/* Same rule as the server: a resolved pull-out whose unit isn't in yet. */}
        {can(me, "USAGE", "C") && jo.status === "RESOLVED" && !r?.serialId && (
          <Button size="sm" onClick={() => setReceiving(true)}>
            <PackageCheck /> Receive unit
          </Button>
        )}
        {can(me, "JOB_ORDERS", "U") && (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            Edit pull-out
          </Button>
        )}
      </div>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>{editing && <PullOutForm jo={jo} record={r ?? null} onDone={() => setEditing(false)} />}</DialogContent>
      </Dialog>
      <Dialog open={receiving} onOpenChange={setReceiving}>
        <DialogContent>{receiving && <ReceiveUnitForm jo={jo} serialNumber={r?.serialNumber ?? ""} onDone={() => setReceiving(false)} />}</DialogContent>
      </Dialog>
    </div>
  );
}

function PullOutForm({ jo, record, onDone }: { jo: JobOrderDetail; record: ModemPullOut | null; onDone: () => void }) {
  const qc = useQueryClient();
  const received = !!record?.serialId;
  const [serialNumber, setSerialNumber] = useState(record?.serialNumber ?? "");
  const [modemCondition, setModemCondition] = useState(record?.modemCondition ?? "");
  const [visitedAt, setVisitedAt] = useState(toLocalInput(record?.visitedAt));
  const [specialInstruction, setSpecialInstruction] = useState(record?.specialInstruction ?? "");
  const [remarks, setRemarks] = useState(record?.remarks ?? "");
  const save = useMutation({
    // Cleared fields are sent as null. A received unit's serial comes from the warehouse, so it is left out.
    mutationFn: () =>
      api("PUT", `/job-orders/${jo.id}/modem-pull-out`, {
        ...(received ? {} : { serialNumber: serialNumber.trim() || null }),
        modemCondition: modemCondition.trim() || null,
        visitedAt: fromLocalInput(visitedAt) ?? null,
        specialInstruction: specialInstruction.trim() || null,
        remarks: remarks.trim() || null,
      }),
    onSuccess: () => {
      toast.success("Pull-out saved");
      void qc.invalidateQueries({ queryKey: ["job-order", jo.id, "modem-pull-out"] });
      onDone();
    },
    onError: (e) => toast.error(errorText(e, "Could not save the pull-out")),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="space-y-4"
    >
      <DialogHeader>
        <DialogTitle>Edit pull-out</DialogTitle>
        <DialogDescription>
          {jo.joNumber} · {fullName(jo.customer)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Modem serial" htmlFor="po-serial">
          <Input id="po-serial" maxLength={100} value={serialNumber} disabled={received} onChange={(e) => setSerialNumber(e.target.value)} />
        </Field>
        <Field label="Modem condition" htmlFor="po-condition">
          <Input id="po-condition" maxLength={100} value={modemCondition} onChange={(e) => setModemCondition(e.target.value)} />
        </Field>
      </div>
      {received && <p className="text-xs text-muted-foreground">The serial was set when the warehouse received the unit.</p>}
      <Field label="Visited" htmlFor="po-visited">
        <Input id="po-visited" type="datetime-local" value={visitedAt} onChange={(e) => setVisitedAt(e.target.value)} />
      </Field>
      <Field label="Special instruction" htmlFor="po-instruction">
        <Textarea id="po-instruction" maxLength={2000} value={specialInstruction} onChange={(e) => setSpecialInstruction(e.target.value)} />
      </Field>
      <Field label="Remarks" htmlFor="po-remarks">
        <Textarea id="po-remarks" maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** `POST /serials/lookup` row. */
interface Hit {
  id: string;
  serialNo: string;
  materialId: string;
  status: SerialStatus;
}

/**
 * The warehouse takes the customer's unit back (Inventory W7 pull-out): the serial goes from INSTALLED at the customer
 * to PULLED_OUT at the receiving location, and the pull-out record keeps it. The server checks it is this customer's.
 */
function ReceiveUnitForm({ jo, serialNumber, onDone }: { jo: JobOrderDetail; serialNumber: string; onDone: () => void }) {
  const refs = useRefs();
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [serialNo, setSerialNo] = useState(serialNumber);
  const [pickedId, setPickedId] = useState("");
  const [locationId, setLocationId] = useState("");

  const no = useDebounced(serialNo.trim());
  const lookup = useQuery({
    queryKey: ["/serials/lookup", no, tenantId],
    queryFn: () => api<{ found: Hit[]; missing: string[] }>("POST", "/serials/lookup", { serialNos: [no], tenantId: tenantId ?? undefined }),
    enabled: !!no,
  });
  const settled = no === serialNo.trim() && !!lookup.data;
  const found = settled ? lookup.data.found : [];
  const installed = found.filter((s) => s.status === "INSTALLED");
  const serial = installed.length === 1 ? installed[0] : installed.find((s) => s.id === pickedId);
  const serialProblem = !settled
    ? null
    : found.length === 0
      ? "Not found"
      : installed.length === 0
        ? `Not installed (${[...new Set(found.map((s) => SERIAL_STATUS_LABEL[s.status]))].join(", ")})`
        : null;

  const save = useMutation({
    mutationFn: () => api("POST", `/job-orders/${jo.id}/modem-pull-out/receive`, { serialId: serial?.id, locationId }),
    onSuccess: () => {
      toast.success(`Unit received at ${refs.locations.get(locationId)?.name ?? "the location"}`);
      invalidateUsage(qc, jo.id);
      onDone();
    },
    onError: (e) => toast.error(errorText(e, "Could not receive the unit")),
  });
  const valid = !!serial && !!locationId;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate();
      }}
      className="space-y-4"
    >
      <DialogHeader>
        <DialogTitle>Receive unit</DialogTitle>
        <DialogDescription>
          {jo.joNumber} · {fullName(jo.customer)}. Scan the unit the crew brought back. It must be installed at this customer; it returns to stock as Pulled out.
        </DialogDescription>
      </DialogHeader>
      <Field label="Serial number" htmlFor="receive-serial">
        <Input id="receive-serial" value={serialNo} onChange={(e) => setSerialNo(e.target.value)} maxLength={100} autoComplete="off" />
        {lookup.isError && <p className="text-xs text-destructive">{lookup.error.message}</p>}
        {serialProblem && <p className="text-xs text-destructive">{serialProblem}</p>}
        {installed.length > 1 && (
          <NativeSelect aria-label="Material" value={pickedId} onChange={(e) => setPickedId(e.target.value)} className="w-full!">
            <NativeSelectOption value="">This number exists on several materials. Pick one</NativeSelectOption>
            {installed.map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {refs.materials.get(s.materialId)?.code ?? s.materialId}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        {serial && <p className="text-xs text-muted-foreground">Installed · {refs.materials.get(serial.materialId)?.code}</p>}
      </Field>
      <Field label="Receiving location" htmlFor="receive-location">
        <NativeSelect id="receive-location" required value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full!">
          <NativeSelectOption value="">Select a location</NativeSelectOption>
          {refs.locationList
            .filter((l) => l.isActive)
            .map((l) => (
              <NativeSelectOption key={l.id} value={l.id}>
                {l.name}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid || save.isPending}>
          Receive unit
        </Button>
      </DialogFooter>
    </form>
  );
}
