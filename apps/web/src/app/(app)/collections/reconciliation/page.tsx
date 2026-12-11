"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FormError, LogDialog } from "@/components/business-center/common";
import { CollectionDate, today, useCollectionsScope } from "@/components/collections/scope";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, downloadFile } from "@/lib/api";
import { dateTime, fullName, money, qs } from "@/lib/format";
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

  if (report.isError) return <LoadError error={report.error} onRetry={() => void report.refetch()} />;
  if (!report.data) return <Skeleton className="h-44" />;
  const { summary } = report.data;
  return <DayDetails key={JSON.stringify([summary?.manualTotal, summary?.notes])}
    day={report.data} path={path} search={search} queryKey={queryKey} />;
}

function DayDetails({ day, path, search, queryKey }: {
  day: CollectionDay; path: string; search: string; queryKey: readonly unknown[];
}) {
  const me = useMe();
  const { timezone } = useCollectionsScope();
  const qc = useQueryClient();
  const { summary } = day;
  const [manual, setManual] = useState(summary?.manualTotal ?? "");
  const [notes, setNotes] = useState(summary?.notes ?? "");
  const [remove, setRemove] = useState<Evidence | null>(null);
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
    onError: () => { void qc.invalidateQueries({ queryKey }); },
  });
  const busy = update.isPending;
  const sign = (action: "verify" | "approve" | "reopen") => update.mutate({ method: "POST", suffix: `/${action}` });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Total label="System total (net)" amount={day.systemTotal} matches={day.matchesSystem} />
        <Total label="IBAS total" amount={day.ibasTotal} matches={day.matchesIbas} />
        <Total label="Manual total" amount={summary?.manualTotal} />
      </div>
      {update.isError && <FormError>{update.error.message}</FormError>}
      <Card className="gap-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <h2 className="font-semibold">Sign-off</h2>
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
              <Button disabled={busy || dirty} onClick={() => sign("approve")}>Approve</Button>}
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
            if (!busy) update.mutate({ method: "PUT", body: { manualTotal: manual || null, notes: notes || null } });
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
                {writable && <Button variant="outline" size="sm" disabled={busy} onClick={() => { update.reset(); setRemove(file); }}>Remove</Button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No evidence attached.</p>}
        {writable && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const form = event.currentTarget;
            update.mutate({ method: "POST", suffix: "/files", body: new FormData(form) }, { onSuccess: () => form.reset() });
          }}>
            <Field label="Evidence file" htmlFor="collection-evidence">
              <Input id="collection-evidence" name="file" type="file" accept=".jpg,.jpeg,.png,.pdf" required disabled={busy} />
            </Field>
            <Button type="submit" variant="outline" disabled={busy}>Attach evidence</Button>
          </form>
        )}
      </Card>
      {remove && (
        <LogDialog title="Remove evidence" description={`Remove ${remove.originalName} from this collection day?`} close={() => { if (!busy) setRemove(null); }}>
          {update.isError && <FormError>{update.error.message}</FormError>}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setRemove(null)}>Cancel</Button>
            <Button variant="destructive" disabled={busy || !writable}
              onClick={() => update.mutate({ method: "DELETE", suffix: `/files/${remove.id}` })}>Remove evidence</Button>
          </DialogFooter>
        </LogDialog>
      )}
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
