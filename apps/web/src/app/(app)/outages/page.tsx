"use client";

import { OUTAGE_TYPES, type OutageType } from "@nexus/shared";
import { useState } from "react";
import { AccessDenied } from "@/components/app-recovery";
import { DateField, LogDialog, LogForm, LogTable, NotesField, Remarks, instant, text, useLogPage } from "@/components/business-center/common";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateTime, toLocalInput } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";

const path = "/outages";
const labels: Record<OutageType, string> = { REPORTED: "Reported", UNREPORTED: "Unreported" };
interface Outage {
  id: string;
  tenantId: string;
  type: OutageType;
  area: string;
  startedAt: string;
  resolvedAt: string | null;
  remarks: string | null;
}

export default function OutagesPage() {
  const me = useMe();
  return can(me, "NETWORK", "R") ? <Outages /> : <AccessDenied />;
}

function Outages() {
  const me = useMe();
  const { tenantId } = useSession();
  const [status, setStatus] = useState("open");
  const [edit, setEdit] = useState<Outage | "new" | null>(null);
  const { list, cursor } = useLogPage<Outage>(path, { open: status === "" ? undefined : status === "open" });
  const writer = me.role === "SUPER_ADMIN" || me.role === "ADMIN" || me.role === "BC_OFFICER";
  const canCreate = writer && can(me, "NETWORK", "C");
  const canEdit = writer && can(me, "NETWORK", "U");
  const needsTenant = me.role === "SUPER_ADMIN" && !tenantId;

  return (
    <>
      <PageHeader title="Outages" actions={canCreate && <Button disabled={needsTenant} onClick={() => setEdit("new")}>New outage</Button>} />
      {canCreate && needsTenant && <p className="mb-4 text-sm text-muted-foreground">Pick a tenant in the sidebar to record an outage.</p>}
      <NativeSelect aria-label="Outage status" className="mb-4 max-w-48" value={status}
        onChange={(e) => { setStatus(e.target.value); cursor.reset(); }}>
        <NativeSelectOption value="">All outages</NativeSelectOption>
        <NativeSelectOption value="open">Open</NativeSelectOption>
        <NativeSelectOption value="resolved">Resolved</NativeSelectOption>
      </NativeSelect>
      <LogTable label="Outages table" list={list} cursor={cursor} empty="No outages match."
        headings={["Area", "Type", "Status", "Started", "Resolved", "Remarks", ...(me.role === "SUPER_ADMIN" ? ["Tenant"] : []), ...(canEdit ? [""] : [])]}
        cells={(row) => [
          <Remarks key="area" value={row.area} />, labels[row.type],
          <StatusBadge key="status" tone={row.resolvedAt ? "success" : "warning"}>{row.resolvedAt ? "Resolved" : "Open"}</StatusBadge>,
          dateTime(row.startedAt, me.tenant?.timezone), dateTime(row.resolvedAt, me.tenant?.timezone), <Remarks key="remarks" value={row.remarks} />,
          ...(me.role === "SUPER_ADMIN" ? [row.tenantId] : []),
          ...(canEdit ? [<Button key="edit" variant="outline" size="sm" onClick={() => setEdit(row)}>Edit outage</Button>] : []),
        ]} />
      {edit && <OutageForm row={edit === "new" ? undefined : edit} tenantId={me.role === "SUPER_ADMIN" ? tenantId : null} close={() => setEdit(null)} />}
    </>
  );
}

function OutageForm({ row, tenantId, close }: { row?: Outage; tenantId: string | null; close: () => void }) {
  return (
    <LogDialog title={row ? "Edit outage" : "New outage"} description="Enter a resolution time when service is restored." close={close}
      fallback={() => document.querySelector<HTMLElement>('[aria-label="Outage status"]')}>
      <LogForm path={row ? `${path}/${row.id}` : path} method={row ? "PATCH" : "POST"} close={close} success="Outage saved."
        serialize={(form) => ({
          ...(!row && tenantId ? { tenantId } : {}),
          type: text(form, "type"), area: text(form, "area"),
          startedAt: row && text(form, "startedAt") === toLocalInput(row.startedAt) ? row.startedAt : instant(form, "startedAt"),
          resolvedAt: row && text(form, "resolvedAt") === toLocalInput(row.resolvedAt) ? row.resolvedAt : instant(form, "resolvedAt") ?? null,
          remarks: text(form, "remarks") || null,
        })}>
        <Field label="Type" htmlFor="outage-type">
          <NativeSelect id="outage-type" name="type" defaultValue={row?.type ?? "REPORTED"} className="w-full!">
            {OUTAGE_TYPES.map((type) => <NativeSelectOption key={type} value={type}>{labels[type]}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Affected area" htmlFor="outage-area">
          <Input id="outage-area" name="area" defaultValue={row?.area} maxLength={300} required />
        </Field>
        <DateField name="startedAt" label="Started" value={row?.startedAt} required now={!row} />
        <DateField name="resolvedAt" label="Resolved" value={row?.resolvedAt} />
        <NotesField value={row?.remarks} />
      </LogForm>
    </LogDialog>
  );
}
