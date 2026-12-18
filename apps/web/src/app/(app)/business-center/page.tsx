"use client";

import {
  COMMUNICATION_STATUSES, SERVICE_TYPES, JOB_ORDER_TYPES, JOB_ORDER_TYPE_LABEL, JOB_ORDER_STATUS_LABEL, JOB_ORDER_SOURCES, JOB_ORDER_SOURCE_LABEL,
  type CommunicationStatus, type ServiceType,
} from "@nexus/shared";
import { useState } from "react";
import {
  CustomerCell, DateField, FormError, LogDialog, LogForm, LogTable, NotesField, OptionsError, Remarks, instant, text, useLogOptions, useLogPage,
  type CustomerSummary, type LinkedJobOrder, type LogOption, type LogRow,
} from "@/components/business-center/common";
import { CustomerPicker } from "@/components/customer-picker";
import { Field } from "@/components/customer-form";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateTime, fullName, toLocalInput } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, Named } from "@/lib/types";

const path = "/communication-logs";
const services: Record<ServiceType, string> = { TECHNICAL: "Technical", NON_TECHNICAL: "Non technical", AFTER_SALES: "After sales" };
const statuses: Record<CommunicationStatus, string> = { RESOLVED: "Resolved", CALLBACK: "Callback", FOR_JO: "For JO", FOR_REQUEST: "For request" };

interface CommunicationLog extends LogRow {
  tenantId: string;
  customer: CustomerSummary;
  channel: Named;
  concern: Named;
  action: Named | null;
  serviceType: ServiceType;
  status: CommunicationStatus;
  startedAt: string;
  endedAt: string | null;
  jobOrder: LinkedJobOrder | null;
  remarks: string | null;
}

export default function CommunicationLogsPage() {
  const me = useMe();
  const [status, setStatus] = useState("");
  const [edit, setEdit] = useState<CommunicationLog | "new" | null>(null);
  const [jobOrderId, setJobOrderId] = useState<string | null>(null);
  const { list, cursor } = useLogPage<CommunicationLog>(path, { status });
  const writable = can(me, "BUSINESS_CENTER", "U");

  return (
    <>
      <PageHeader title="Communication logs" actions={can(me, "BUSINESS_CENTER", "C") &&
        <Button onClick={() => setEdit("new")}>New communication log</Button>} />
      <NativeSelect aria-label="Status" className="mb-4 max-w-52" value={status}
        onChange={(e) => { setStatus(e.target.value); cursor.reset(); }}>
        <NativeSelectOption value="">All statuses</NativeSelectOption>
        {COMMUNICATION_STATUSES.map((s) => <NativeSelectOption key={s} value={s}>{statuses[s]}</NativeSelectOption>)}
      </NativeSelect>
      <LogTable label="Communication logs table" list={list} cursor={cursor} empty="No communication logs match."
        headings={["Customer", "Started", "Ended", "Channel", "Service / concern", "Action", "Status", "Job order", "Remarks", "Recorded by", ...(writable ? [""] : [])]}
        cells={(row) => [
          <CustomerCell key="customer" customer={row.customer} />,
          dateTime(row.startedAt, me.tenant?.timezone),
          dateTime(row.endedAt, me.tenant?.timezone),
          row.channel.name,
          <div key="service"><div>{services[row.serviceType]}</div><div className="text-muted-foreground">{row.concern.name}</div></div>,
          row.action?.name ?? "—",
          <StatusBadge key="status" tone={row.status === "RESOLVED" ? "success" : "neutral"}>{statuses[row.status]}</StatusBadge>,
          row.jobOrder ? (
            <>
              {can(me, "JOB_ORDERS", "R") ? (
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setJobOrderId(row.jobOrder!.id)}>{row.jobOrder.joNumber}</Button>
              ) : row.jobOrder.joNumber}
              <div className="text-xs text-muted-foreground">{JOB_ORDER_STATUS_LABEL[row.jobOrder.status]}</div>
            </>
          ) : "—",
          <Remarks key="remarks" value={row.remarks} />,
          fullName(row.createdBy),
          ...(writable ? [<Button key="edit" variant="outline" size="sm" onClick={() => setEdit(row)}>Edit log</Button>] : []),
        ]} />
      {edit && <CommunicationForm row={edit === "new" ? undefined : edit} close={() => setEdit(null)} />}
      {jobOrderId && <JobOrderSheet id={jobOrderId} onClose={() => setJobOrderId(null)} />}
    </>
  );
}

function CommunicationForm({ row, close }: { row?: CommunicationLog; close: () => void }) {
  const me = useMe();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const tenantId = row?.tenantId ?? customer?.tenantId ?? me.tenantId ?? undefined;
  const options = useLogOptions(tenantId, true);
  const subject = row?.customer ?? customer;
  return (
    <LogDialog title={row ? "Edit communication log" : "New communication log"} description="Record an inbound customer contact." close={close}
      fallback={() => document.querySelector<HTMLElement>('[aria-label="Status"]')}>
      {!row && <Field label="Customer" htmlFor="communication-customer">
        <CustomerPicker id="communication-customer" value={customer} onChange={setCustomer} />
      </Field>}
      {row && <p className="text-sm font-medium">{fullName(row.customer)}</p>}
      <OptionsError options={options} />
      {subject && options.isPending && <p className="text-sm text-muted-foreground">Loading log options…</p>}
      {subject && options.data && (
        <CommunicationFields key={subject.id} row={row} customerId={subject.id} options={options.data} close={close} />
      )}
    </LogDialog>
  );
}

function CommunicationFields({ row, customerId, options, close }: {
  row?: CommunicationLog;
  customerId: string;
  options: LogOption[];
  close: () => void;
}) {
  const [serviceType, setService] = useState<ServiceType>(row?.serviceType ?? "TECHNICAL");
  const [channelId, setChannel] = useState(row?.channel.id ?? "");
  const [concernId, setConcern] = useState(row?.concern.id ?? "");
  const [actionId, setAction] = useState(row?.action?.id ?? "");
  const [status, setStatus] = useState<CommunicationStatus>(row?.status ?? "RESOLVED");
  const channels = options.filter((o) => o.kind === "CHANNEL");
  const concerns = options.filter((o) => o.kind === "CONCERN");
  const concern = concerns.find((o) => o.id === concernId);
  const allowed = serviceType === "TECHNICAL" ? concern?.technicalActionIds : serviceType === "NON_TECHNICAL" ? concern?.nonTechnicalActionIds : undefined;
  const actions = options.filter((o) => o.kind === "ACTION" && (!allowed?.length || allowed.includes(o.id)));
  const action = actions.find((o) => o.id === actionId);
  const actionRequired = serviceType === "TECHNICAL" || !!allowed?.length;
  const forced = !!row?.jobOrder || !!action?.forcesJobOrder;
  const effectiveStatus = forced ? "FOR_JO" : status;
  const opensJob = effectiveStatus === "FOR_JO" && !row?.jobOrder;
  const missingOptions = !channels.length || !concerns.length || (actionRequired && !actions.length);

  return (
    <LogForm path={row ? `${path}/${row.id}` : path} method={row ? "PATCH" : "POST"} close={close}
      disabled={missingOptions} refresh={opensJob ? ["job-orders"] : []} success={opensJob ? "Communication log and job order saved." : "Communication log saved."}
      serialize={(form) => ({
        ...(row ? {} : { customerId }),
        channelId,
        serviceType,
        concernId,
        actionId: action?.id ?? null,
        status: effectiveStatus,
        startedAt: text(form, "startedAt") === toLocalInput(row?.startedAt) ? row?.startedAt : instant(form, "startedAt"),
        endedAt: text(form, "endedAt") === toLocalInput(row?.endedAt) ? row?.endedAt ?? null : instant(form, "endedAt") ?? null,
        remarks: text(form, "remarks") || null,
        ...(opensJob && { jobOrder: {
          type: text(form, "jobType"), source: text(form, "source"), convergeJoNumber: text(form, "convergeJoNumber") || undefined,
          installationSchedule: instant(form, "schedule"), dispatchRemarks: text(form, "dispatchRemarks") || undefined,
        } }),
      })}>
      {missingOptions && <FormError>Ask a tenant administrator to configure the required channels, concerns and actions in Settings.</FormError>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Channel" htmlFor="communication-channel">
          <NativeSelect id="communication-channel" required value={channels.some((o) => o.id === channelId) ? channelId : ""} className="w-full!"
            onChange={(e) => setChannel(e.target.value)}>
            <NativeSelectOption value="">{row && !channels.some((o) => o.id === row.channel.id) ? `${row.channel.name} is inactive. Select a channel.` : "Select a channel"}</NativeSelectOption>
            {channels.map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Service type" htmlFor="communication-service">
          <NativeSelect id="communication-service" value={serviceType} className="w-full!"
            onChange={(e) => { setService(e.target.value as ServiceType); setAction(""); }}>
            {SERVICE_TYPES.map((s) => <NativeSelectOption key={s} value={s}>{services[s]}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Concern" htmlFor="communication-concern">
          <NativeSelect id="communication-concern" value={concern?.id ?? ""} className="w-full!" required
            onChange={(e) => { setConcern(e.target.value); setAction(""); }}>
            <NativeSelectOption value="">{row && !concerns.some((o) => o.id === row.concern.id) ? `${row.concern.name} is inactive. Select a concern.` : "Select a concern"}</NativeSelectOption>
            {concerns.map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Action" htmlFor="communication-action">
          <NativeSelect id="communication-action" value={action?.id ?? ""} className="w-full!" required={actionRequired}
            onChange={(e) => setAction(e.target.value)}>
            <NativeSelectOption value="">{actionRequired ? "Select an action" : "No action"}</NativeSelectOption>
            {actions.map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Status" htmlFor="communication-status">
          <NativeSelect id="communication-status" value={effectiveStatus} className="w-full!" disabled={forced}
            onChange={(e) => setStatus(e.target.value as CommunicationStatus)}>
            {COMMUNICATION_STATUSES.map((s) => <NativeSelectOption key={s} value={s}>{statuses[s]}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField name="startedAt" label="Started" value={row?.startedAt} required now={!row} />
        <DateField name="endedAt" label="Ended" value={row?.endedAt} />
      </div>
      <NotesField value={row?.remarks} />
      {opensJob && (
        <fieldset className="min-w-0 space-y-4 rounded-lg border p-4">
          <legend className="px-1 text-sm font-semibold">Job order for Dispatch</legend>
          <Field label="Job order type" htmlFor="communication-job-type">
            <NativeSelect id="communication-job-type" name="jobType" className="w-full!" required defaultValue="">
              <NativeSelectOption value="">Select a job order type</NativeSelectOption>
              {JOB_ORDER_TYPES.filter((type) => type !== "ACTIVATION").map((type) => <NativeSelectOption key={type} value={type}>{JOB_ORDER_TYPE_LABEL[type]}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field label="Job order source" htmlFor="communication-job-source">
            <NativeSelect id="communication-job-source" name="source" className="w-full!" defaultValue="INTERNAL">
              {JOB_ORDER_SOURCES.map((source) => <NativeSelectOption key={source} value={source}>{JOB_ORDER_SOURCE_LABEL[source]}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field label="Converge job order number" htmlFor="communication-converge">
            <Input id="communication-converge" name="convergeJoNumber" maxLength={50} />
          </Field>
          <DateField name="schedule" label="Schedule" />
          <NotesField name="dispatchRemarks" label="Dispatch remarks" />
        </fieldset>
      )}
    </LogForm>
  );
}
