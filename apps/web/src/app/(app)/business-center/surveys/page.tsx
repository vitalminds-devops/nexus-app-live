"use client";

import { CALL_STATUS_LABEL, JOB_ORDER_STATUS_LABEL, SURVEY_TYPES, SURVEY_RATING_FIELDS, type CallStatus, type SurveyType } from "@nexus/shared";
import { useState } from "react";
import {
  CallFields, CustomerCell, LogDialog, LogForm, LogTable, NotesField, Remarks, instant, text, useCanWriteLogs, useLogPage,
  type CustomerSummary, type LinkedJobOrder, type LogRow,
} from "@/components/business-center/common";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { dateTime, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";

const path = "/surveys";
const eligible = "/surveys/eligible-job-orders";
const surveyLabels: Record<SurveyType, string> = { PIS: "PIS · Post-installation", PRS: "PRS · Post-repair" };
const scores = [1, 2, 3, 4, 5];

interface EligibleJob extends LinkedJobOrder {
  customer: CustomerSummary;
  completedAt: string | null;
}

interface SurveyLog extends LogRow {
  customer: CustomerSummary;
  jobOrder: LinkedJobOrder;
  type: SurveyType;
  callStatus: CallStatus;
  calledAt: string;
  endedAt: string | null;
  ratings: number[];
  clientRemarks: string | null;
  remarks: string | null;
}

export default function SurveysPage() {
  const [type, setType] = useState<SurveyType>("PIS");
  return (
    <div className="space-y-8">
      <PageHeader title="Surveys" />
      <section aria-label="Eligible job orders">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Eligible job orders</h2>
          <NativeSelect aria-label="Survey type" className="max-w-56" value={type} onChange={(e) => setType(e.target.value as SurveyType)}>
            {SURVEY_TYPES.map((value) => <NativeSelectOption value={value} key={value}>{surveyLabels[value]}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <EligibleJobs key={type} type={type} />
      </section>
      <SurveyHistory />
    </div>
  );
}

function EligibleJobs({ type }: { type: SurveyType }) {
  const { list, cursor } = useLogPage<EligibleJob>(eligible, { type });
  const [selected, setSelected] = useState<EligibleJob | null>(null);
  const tz = useMe().tenant?.timezone;
  const writable = useCanWriteLogs();
  return (
    <>
      <LogTable label="Eligible job orders table" list={list} cursor={cursor} empty={`No job orders are eligible for ${type}.`}
        headings={["Job order", "Customer", "Status", "Completed", ...(writable ? [""] : [])]}
        cells={(row) => [
          row.joNumber, <CustomerCell key="customer" customer={row.customer} />, JOB_ORDER_STATUS_LABEL[row.status], dateTime(row.completedAt, tz),
          ...(writable ? [<Button key="record" variant="outline" size="sm" onClick={() => setSelected(row)}>Record survey</Button>] : []),
        ]} />
      {selected && <SurveyForm job={selected} type={type} close={() => setSelected(null)} />}
    </>
  );
}

function SurveyHistory() {
  const { list, cursor } = useLogPage<SurveyLog>(path);
  const tz = useMe().tenant?.timezone;
  return (
    <section aria-label="Survey history">
      <h2 className="mb-3 text-lg font-semibold">Survey history</h2>
      <LogTable label="Survey history table" list={list} cursor={cursor} empty="No surveys recorded."
        headings={["Job order", "Customer", "Survey", "Outcome", "Call started", "Call ended", "Ratings", "Client remarks", "Remarks", "Recorded by"]}
        cells={(row) => [
          row.jobOrder.joNumber, <CustomerCell key="customer" customer={row.customer} />, row.type, CALL_STATUS_LABEL[row.callStatus],
          dateTime(row.calledAt, tz), dateTime(row.endedAt, tz),
          row.ratings.length > 0 ? <details key="ratings">
            <summary className="cursor-pointer">View ratings</summary>
            <dl className="mt-2 min-w-52 space-y-1 whitespace-normal">
              {SURVEY_RATING_FIELDS.map(({ key, label }, index) => (
                <div key={key} className="flex justify-between gap-2"><dt>{label}</dt><dd>{row.ratings[index]}</dd></div>
              ))}
            </dl>
          </details> : "—",
          <Remarks key="client-remarks" value={row.clientRemarks} />, <Remarks key="remarks" value={row.remarks} />, fullName(row.createdBy),
        ]} />
    </section>
  );
}

function SurveyForm({ job, type, close }: { job: EligibleJob; type: SurveyType; close: () => void }) {
  const [status, setStatus] = useState<CallStatus | "">("");
  return (
    <LogDialog title={`Record ${type} survey`} description={`${job.joNumber} · ${fullName(job.customer)}`} close={close}
      fallback={() => document.querySelector<HTMLElement>('[aria-label="Survey type"]')}>
      <LogForm path={path} close={close} refresh={[eligible]} success="Survey saved." serialize={(form) => ({
        jobOrderId: job.id, type, callStatus: status, calledAt: instant(form, "calledAt"), endedAt: instant(form, "endedAt"),
        ...(status === "CONTACTED" && { ratings: SURVEY_RATING_FIELDS.map(({ key }) => Number(form.get(key))) }),
        clientRemarks: text(form, "clientRemarks") || undefined,
        remarks: text(form, "remarks") || undefined,
      })}>
        <CallFields status={status} onStatus={setStatus} />
        {status === "CONTACTED" && (
          <fieldset className="grid min-w-0 gap-4 rounded-lg border p-4 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Ratings (1–5)</legend>
            {SURVEY_RATING_FIELDS.map(({ key, label }) => (
              <Field label={label} htmlFor={key} key={key}>
                <NativeSelect id={key} name={key} required defaultValue="" className="w-full!">
                  <NativeSelectOption value="">Select a rating</NativeSelectOption>
                  {scores.map((score) => <NativeSelectOption key={score} value={score}>{score}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
            ))}
          </fieldset>
        )}
        <NotesField name="clientRemarks" label="Client remarks" />
        <NotesField />
      </LogForm>
    </LogDialog>
  );
}
