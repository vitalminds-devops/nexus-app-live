"use client";

import { CALL_STATUS_LABEL, OUTBOUND_CALL_TYPES, type CallStatus, type OutboundCallType } from "@nexus/shared";
import { useState } from "react";
import {
  CallFields, CustomerCell, LogDialog, LogForm, LogTable, NotesField, Remarks, instant, text, useCanWriteLogs, useLogPage,
  type CustomerSummary, type LogRow,
} from "@/components/business-center/common";
import { PageHeader } from "@/components/page-header";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer } from "@/lib/types";
import { useDebounced } from "@/lib/warehouse";

const path = "/outbound-calls";

interface OutboundCall extends LogRow {
  customer: CustomerSummary;
  callType: OutboundCallType;
  callStatus: CallStatus;
  calledAt: string;
  endedAt: string | null;
  remarks: string | null;
}

export default function OutboundPage() {
  const me = useMe();
  return (
    <div className="space-y-8">
      <PageHeader title="ADS/PDS call-outs" />
      {can(me, "JOB_ORDERS", "R") && <SubscriberList />}
      <CallHistory />
    </div>
  );
}

function SubscriberList() {
  const [type, setType] = useState<OutboundCallType>("ADS");
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const q = useDebounced(search.trim());
  const writable = useCanWriteLogs();
  return (
    <section aria-label="Subscribers">
      <h2 className="mb-3 text-lg font-semibold">Subscribers</h2>
      <div className="mb-4 flex flex-wrap gap-3">
        <NativeSelect aria-label="Subscriber status" className="max-w-32" value={type} onChange={(e) => setType(e.target.value as OutboundCallType)}>
          {OUTBOUND_CALL_TYPES.map((status) => <NativeSelectOption key={status} value={status}>{status}</NativeSelectOption>)}
        </NativeSelect>
        <Input aria-label="Search subscribers" className="w-full sm:w-72" placeholder="Search by name or account number"
          value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <SubscriberTable key={JSON.stringify([type, q])} type={type} q={q} logCall={writable ? setCustomer : undefined} />
      {customer && <OutboundForm customer={customer} type={type} close={() => setCustomer(null)} />}
    </section>
  );
}

function SubscriberTable({ type, q, logCall }: { type: OutboundCallType; q: string; logCall?: (customer: Customer) => void }) {
  const { list, cursor } = useLogPage<Customer>("/customers", { status: type, q });
  return <LogTable label="Outbound customers table" list={list} cursor={cursor} empty={`No ${type} subscribers match.`}
    headings={["Customer", "Mobile number", ...(logCall ? [""] : [])]}
    cells={(row) => [
      <CustomerCell key="customer" customer={row} />,
      row.mobileNumber ?? "—",
      ...(logCall ? [<Button key="log-call" variant="outline" size="sm" onClick={() => logCall(row)}>Log call</Button>] : []),
    ]} />;
}

function CallHistory() {
  const { list, cursor } = useLogPage<OutboundCall>(path);
  const tz = useMe().tenant?.timezone;
  return (
    <section aria-label="Outbound call history">
      <h2 className="mb-3 text-lg font-semibold">Call history</h2>
      <LogTable label="Outbound call history table" list={list} cursor={cursor} empty="No outbound calls recorded."
        headings={["Customer", "Call type", "Outcome", "Call started", "Call ended", "Remarks", "Recorded by"]}
        cells={(row) => [
          <CustomerCell key="customer" customer={row.customer} />, row.callType, CALL_STATUS_LABEL[row.callStatus],
          dateTime(row.calledAt, tz), dateTime(row.endedAt, tz), <Remarks key="remarks" value={row.remarks} />, fullName(row.createdBy),
        ]} />
    </section>
  );
}

function OutboundForm({ customer, type, close }: { customer: Customer; type: OutboundCallType; close: () => void }) {
  const [status, setStatus] = useState<CallStatus | "">("");
  return (
    <LogDialog title={`Log ${type} call`} description={fullName(customer)} close={close}>
      <LogForm path={path} close={close} success="Outbound call saved." serialize={(form) => ({
        customerId: customer.id, callType: type, callStatus: status,
        calledAt: instant(form, "calledAt"), endedAt: instant(form, "endedAt"),
        remarks: text(form, "remarks") || undefined,
      })}>
        <CallFields status={status} onStatus={setStatus} />
        <NotesField />
      </LogForm>
    </LogDialog>
  );
}
