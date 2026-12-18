"use client";

import { type InquiryType } from "@nexus/shared";
import { useState } from "react";
import {
  CustomerCell, DateField, LogDialog, LogForm, LogTable, NotesField, Remarks, instant, text, useCanWriteLogs, useLogPage,
  type CustomerSummary, type LogRow,
} from "@/components/business-center/common";
import { Field } from "@/components/customer-form";
import { CustomerPicker } from "@/components/customer-picker";
import { PageHeader } from "@/components/page-header";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateTime, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Customer } from "@/lib/types";

const path = "/inquiries";
interface Inquiry extends LogRow {
  type: InquiryType;
  customer: CustomerSummary | null;
  name: string | null;
  concern: string;
  occurredAt: string;
}

export default function InquiriesPage() {
  const [creating, setCreating] = useState(false);
  const { list, cursor } = useLogPage<Inquiry>(path);
  const tz = useMe().tenant?.timezone;
  const writable = useCanWriteLogs();
  return (
    <>
      <PageHeader title="Inquiries" actions={writable && <Button onClick={() => setCreating(true)}>New inquiry</Button>} />
      <LogTable label="Inquiries table" list={list} cursor={cursor} empty="No inquiries recorded."
        headings={["Name", "Type", "Concern", "Occurred", "Recorded by"]}
        cells={(row) => [
          row.customer ? <CustomerCell key="customer" customer={row.customer} /> : row.name,
          row.type === "CLIENT" ? "Client" : "Non-client", <Remarks key="concern" value={row.concern} />,
          dateTime(row.occurredAt, tz), fullName(row.createdBy),
        ]} />
      {creating && <InquiryForm close={() => setCreating(false)} />}
    </>
  );
}

function InquiryForm({ close }: { close: () => void }) {
  const me = useMe();
  const [type, setType] = useState<InquiryType>("CLIENT");
  const [customer, setCustomer] = useState<Customer | null>(null);
  return (
    <LogDialog title="New inquiry" description="Record a question from a client or non-client." close={close}>
      <LogForm path={path} close={close} disabled={type === "CLIENT" && !customer} success="Inquiry saved."
        serialize={(form) => ({
          type,
          ...(type === "CLIENT" ? { customerId: customer?.id } : { name: text(form, "name") }),
          concern: text(form, "concern"), occurredAt: instant(form, "occurredAt"),
        })}>
        <Field label="Inquiry type" htmlFor="inquiry-type">
          <NativeSelect id="inquiry-type" value={type} className="w-full!" onChange={(e) => setType(e.target.value as InquiryType)}>
            <NativeSelectOption value="CLIENT">Client</NativeSelectOption>
            {me.tenantId && <NativeSelectOption value="NON_CLIENT">Non-client</NativeSelectOption>}
          </NativeSelect>
        </Field>
        {type === "CLIENT" ? (
          <Field label="Customer" htmlFor="inquiry-customer">
            <CustomerPicker id="inquiry-customer" value={customer} onChange={setCustomer} />
          </Field>
        ) : (
          <Field label="Name" htmlFor="inquiry-name">
            <Input id="inquiry-name" name="name" maxLength={200} required />
          </Field>
        )}
        <DateField name="occurredAt" label="Occurred" required now />
        <NotesField name="concern" label="Concern" required />
      </LogForm>
    </LogDialog>
  );
}
