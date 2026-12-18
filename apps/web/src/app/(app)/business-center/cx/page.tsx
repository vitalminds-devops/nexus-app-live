"use client";

import { SURVEY_TYPES, type SurveyType } from "@nexus/shared";
import { useState } from "react";
import {
  CustomerCell, DateField, FormError, LogDialog, LogForm, LogTable, NotesField, OptionsError, Remarks, instant, text, useCanWriteLogs, useLogOptions, useLogPage,
  type CustomerSummary, type LogRow,
} from "@/components/business-center/common";
import { Field } from "@/components/customer-form";
import { CustomerPicker } from "@/components/customer-picker";
import { PageHeader } from "@/components/page-header";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { dateTime, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Customer, Named } from "@/lib/types";

const path = "/cx-logs";
interface CxLog extends LogRow {
  customer: CustomerSummary;
  category: Named;
  surveyType: SurveyType | null;
  occurredAt: string;
  remarks: string | null;
}

export default function CxLogsPage() {
  const [creating, setCreating] = useState(false);
  const { list, cursor } = useLogPage<CxLog>(path);
  const tz = useMe().tenant?.timezone;
  const writable = useCanWriteLogs();
  return (
    <>
      <PageHeader title="CX logs" actions={writable && <Button onClick={() => setCreating(true)}>New CX log</Button>} />
      <LogTable label="CX logs table" list={list} cursor={cursor} empty="No CX logs recorded."
        headings={["Customer", "Category", "Survey", "Occurred", "Remarks", "Recorded by"]}
        cells={(row) => [
          <CustomerCell key="customer" customer={row.customer} />, row.category.name, row.surveyType ?? "—", dateTime(row.occurredAt, tz),
          <Remarks key="remarks" value={row.remarks} />, fullName(row.createdBy),
        ]} />
      {creating && <CxForm close={() => setCreating(false)} />}
    </>
  );
}

function CxForm({ close }: { close: () => void }) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const options = useLogOptions(customer?.tenantId, !!customer);
  const categories = options.data?.filter((o) => o.kind === "CX_CATEGORY") ?? [];

  return (
    <LogDialog title="New CX log" description="Record a customer experience touchpoint." close={close}>
      <LogForm path={path} close={close} disabled={!customer || !categories.length} success="CX log saved."
        serialize={(form) => ({
          customerId: customer?.id, categoryId: text(form, "categoryId"), surveyType: text(form, "surveyType") || undefined,
          occurredAt: instant(form, "occurredAt"), remarks: text(form, "remarks") || undefined,
        })}>
        <Field label="Customer" htmlFor="cx-customer">
          <CustomerPicker id="cx-customer" value={customer} onChange={setCustomer} />
        </Field>
        <OptionsError options={options} />
        {customer && options.isPending && <p className="text-sm text-muted-foreground">Loading CX categories…</p>}
        {customer && options.isSuccess && !categories.length && <FormError>Ask a tenant administrator to configure CX categories in Settings.</FormError>}
        <Field label="CX category" htmlFor="cx-category">
          <NativeSelect key={customer?.id} id="cx-category" name="categoryId" required defaultValue="" className="w-full!">
            <NativeSelectOption value="">Select a category</NativeSelectOption>
            {categories.map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Survey type" htmlFor="cx-survey">
          <NativeSelect id="cx-survey" name="surveyType" defaultValue="" className="w-full!">
            <NativeSelectOption value="">None</NativeSelectOption>
            {SURVEY_TYPES.map((type) => <NativeSelectOption key={type} value={type}>{type}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <DateField name="occurredAt" label="Occurred" required now />
        <NotesField />
      </LogForm>
    </LogDialog>
  );
}
