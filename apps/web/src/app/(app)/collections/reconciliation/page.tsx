"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/business-center/common";
import { CollectionDate, useCollectionsScope } from "@/components/collections/scope";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, downloadFile } from "@/lib/api";
import { dateTime, fullName, money, qs, today } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

interface Person {
  id: string;
  firstName: string;
  lastName: string;
}

interface Evidence {
  id: string;
  originalName: string;
}

interface CollectionDay {
  systemTotal: string;
  ibasTotal: string;
  matchesSystem: boolean | null;
  matchesIbas: boolean | null;
  summary: {
    manualTotal: string | null;
    notes: string | null;
    verifiedAt: string | null;
    verifiedBy: Person | null;
    approvedAt: string | null;
    approvedBy: Person | null;
  } | null;
  files: Evidence[];
}

export default function ReconciliationPage() {
  const { timezone } = useCollectionsScope();
  const [day, setDay] = useState(() => today(timezone));
  return (
    <>
      <PageHeader title="Daily reconciliation" />
      <CollectionDate day={day} onChange={setDay} />
      {day && <DayReport key={day} date={day} />}
    </>
  );
}

function DayReport({ date }: { date: string }) {
  const { tenantId } = useCollectionsScope();
  const path = `/collection-days/${date}`;
  const search = qs({ tenantId });
  const queryKey = ["/collection-days", date, tenantId];
  const report = useQuery({ queryKey, queryFn: () => api<CollectionDay>("GET", path + search) });
  // Kept here because saving the reconciliation remounts DayDetails.
  const pendingFocus = useRef<string | null>(null);
  const refocus = {
    set: (id: string) => { pendingFocus.current = id; },
    take: () => {
      const id = pendingFocus.current;
      pendingFocus.current = null;
      return id;
    },
  };

  if (report.isError) return <LoadError error={report.error} onRetry={() => void report.refetch()} focusAfter={() => document.getElementById("collection-day")} />;
  if (!report.data) return <Skeleton className="h-44" />;
  const { summary } = report.data;
  return <DayDetails key={JSON.stringify([summary?.manualTotal, summary?.notes])}
    day={report.data} path={path} search={search} queryKey={queryKey} refocus={refocus} />;
}

function DayDetails({ day, path, search, queryKey, refocus }: {
  day: CollectionDay; path: string; search: string; queryKey: readonly unknown[];
  /** The id of the control to focus once a request settles, if the one used is gone or disabled. */
  refocus: { set: (id: string) => void; take: () => string | null };
}) {
  const me = useMe();
  const { timezone } = useCollectionsScope();
  const qc = useQueryClient();
  const { summary } = day;
  const [manual, setManual] = useState(summary?.manualTotal ?? "");
  const [notes, setNotes] = useState(summary?.notes ?? "");
  const [remove, setRemove] = useState<Evidence | null>(null);
  const [approving, setApproving] = useState(false);
  const saving = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const dirty = manual !== (summary?.manualTotal ?? "") || notes !== (summary?.notes ?? "");
  const locked = !!summary?.approvedAt;
  const writable = can(me, "COLLECTIONS", "U") && !locked;
  const signOff = can(me, "COLLECTIONS", "A");
  const admin = me.role === "ADMIN" || me.role === "SUPER_ADMIN";
  const update = useMutation({
    mutationFn: ({ method, suffix = "", body }: { method: string; suffix?: string; body?: object }) =>
      api<CollectionDay | Evidence | undefined>(method, path + suffix + search, body),
    onSuccess: async (result, { method }) => {
      if (result && "systemTotal" in result) {
        qc.setQueryData(queryKey, result);
        if (method === "PUT") {
          setManual(result.summary?.manualTotal ?? "");
          setNotes(result.summary?.notes ?? "");
        }
      }
      await qc.invalidateQueries({ queryKey });
      setRemove(null);
    },
    // Awaited, so a refused confirmation closes after the day has been re-read.
    onError: () => qc.invalidateQueries({ queryKey }),
    onSettled: () => { saving.current = false; },
  });
  const busy = update.isPending;
  useEffect(() => {
    if (busy) return;
    const target = refocus.take();
    if (target && document.activeElement === document.body) document.getElementById(target)?.focus();
  }, [busy, refocus]);
  // One request per action: `busy` only disables the controls after the next render.
  const run: typeof update.mutate = (variables, options) => {
    if (saving.current) return;
    saving.current = true;
    update.mutate(variables, options);
  };
  // The clicked button is gone once the day changes state. A refused confirmation closes; the page shows why.
  const sign = (action: "verify" | "approve" | "reopen") => run({ method: "POST", suffix: `/${action}` }, {
    onSuccess: () => { refocus.set("collection-sign-off"); },
    onSettled: () => setApproving(false),
  });
  const remember = (element: HTMLElement) => { opener.current = element; update.reset(); };
  const returnFocus = (event: Event, fallback: () => HTMLElement | null | undefined) => {
    event.preventDefault();
    (opener.current?.isConnected ? opener.current : fallback())?.focus();
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Total label="System total (net)" amount={day.systemTotal} matches={day.matchesSystem} />
        <Total label="IBAS total" amount={day.ibasTotal} matches={day.matchesIbas} />
        <Total label="Manual total" amount={summary?.manualTotal} />
      </div>
      {update.isError && !approving && !remove && <FormError>{update.error.message}</FormError>}
      <Card className="gap-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <h2 id="collection-sign-off" tabIndex={-1} className="font-semibold outline-none">Sign-off</h2>
            <StatusBadge tone={locked ? "success" : summary?.verifiedAt ? "info" : "neutral"}>
              {locked ? "Approved · locked" : summary?.verifiedAt ? "Verified" : "Open"}
            </StatusBadge>
            {summary?.verifiedAt && <p className="text-sm">Verified by {fullName(summary.verifiedBy)} · {dateTime(summary.verifiedAt, timezone)}</p>}
            {summary?.approvedAt && <p className="text-sm">Approved by {fullName(summary.approvedBy)} · {dateTime(summary.approvedAt, timezone)}</p>}
            {signOff && summary?.verifiedBy?.id === me.id && !locked && <p className="text-sm text-muted-foreground">A different user must approve this day.</p>}
            {signOff && !summary && <p className="text-sm text-muted-foreground">Save the reconciliation before verifying.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {signOff && summary && !summary.verifiedAt && <Button disabled={busy || dirty} onClick={() => sign("verify")}>Verify</Button>}
            {signOff && summary?.verifiedAt && !locked && summary.verifiedBy?.id !== me.id &&
              <Button disabled={busy || dirty} onClick={(event) => { remember(event.currentTarget); setApproving(true); }}>Approve</Button>}
            {signOff && admin && summary?.verifiedAt &&
              <Button variant="outline" disabled={busy} onClick={() => sign("reopen")}>Reopen</Button>}
          </div>
        </div>
      </Card>
      <Card className="gap-4 p-4">
        <h2 className="font-semibold">Manual reconciliation</h2>
        {writable ? (
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            // Set before saving: the re-read remounts this panel before the request's own callbacks run.
            refocus.set("collection-manual-total");
            run({ method: "PUT", body: { manualTotal: manual || null, notes: notes || null } });
          }}>
            <Field label="Manual total (PHP)" htmlFor="collection-manual-total" className="max-w-48">
              <Input id="collection-manual-total" inputMode="decimal" pattern="[0-9]{1,10}([.][0-9]{1,2})?"
                value={manual} disabled={busy} onChange={(event) => setManual(event.target.value)} />
            </Field>
            <Field label="Notes" htmlFor="collection-notes">
              <Textarea id="collection-notes" maxLength={4000} value={notes} disabled={busy} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <Button type="submit" disabled={busy || (!!summary && !dirty)}>Save reconciliation</Button>
          </form>
        ) : <p className="text-sm whitespace-pre-wrap wrap-anywhere">{summary?.notes || "No notes."}</p>}
      </Card>
      <Card className="gap-4 p-4">
        <h2 className="font-semibold">Evidence attachments</h2>
        {day.files.length ? (
          <ul className="divide-y">
            {day.files.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Button variant="link" className="h-auto max-w-full p-0 whitespace-normal wrap-anywhere" size="sm"
                  onClick={() => downloadFile(`${path}/files/${file.id}${search}`, file.originalName).catch((error: Error) => toast.error(error.message))}>
                  {file.originalName}
                </Button>
                {writable && <Button variant="outline" size="sm" disabled={busy} onClick={(event) => { remember(event.currentTarget); setRemove(file); }}>Remove</Button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No evidence attached.</p>}
        {writable && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const form = event.currentTarget;
            run({ method: "POST", suffix: "/files", body: new FormData(form) }, {
              onSuccess: () => {
                form.reset();
                refocus.set("collection-evidence");
              },
            });
          }}>
            <Field label="Evidence file" htmlFor="collection-evidence">
              <Input id="collection-evidence" name="file" type="file" accept=".jpg,.jpeg,.png,.pdf" required disabled={busy} />
            </Field>
            <Button type="submit" variant="outline" disabled={busy}>Attach evidence</Button>
          </form>
        )}
      </Card>
      <AlertDialog open={approving} onOpenChange={(open) => { if (!open && !busy) setApproving(false); }}>
        <AlertDialogContent onCloseAutoFocus={(event) => returnFocus(event, () => document.getElementById("collection-sign-off"))}>
          <AlertDialogHeader>
            <AlertDialogTitle>Approve this collection day?</AlertDialogTitle>
            <AlertDialogDescription>Approval locks the day&apos;s totals, notes and evidence. An administrator can reopen it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button disabled={busy} onClick={() => sign("approve")}>{busy ? "Approving…" : "Approve day"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!remove} onOpenChange={(open) => { if (!open && !busy) setRemove(null); }}>
        <AlertDialogContent onCloseAutoFocus={(event) => returnFocus(event, () => document.getElementById("collection-evidence"))}>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove evidence?</AlertDialogTitle>
            <AlertDialogDescription>Remove {remove?.originalName} from this collection day?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={busy || !writable}
              onClick={() => remove && run({ method: "DELETE", suffix: `/files/${remove.id}` }, { onError: () => setRemove(null) })}>{busy ? "Removing…" : "Remove evidence"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Total({ label, amount, matches }: { label: string; amount?: string | null; matches?: boolean | null }) {
  return (
    <Card className="gap-2 p-4">
      <h2 className="text-sm text-muted-foreground">{label}</h2>
      <p className="text-2xl font-semibold tabular-nums">{money(amount)}</p>
      {matches !== undefined && (
        <div>
          <StatusBadge tone={matches === null ? "neutral" : matches ? "success" : "warning"}>
            {matches === null ? "Awaiting manual total" : matches ? "Matches manual total" : "Differs from manual total"}
          </StatusBadge>
        </div>
      )}
    </Card>
  );
}
