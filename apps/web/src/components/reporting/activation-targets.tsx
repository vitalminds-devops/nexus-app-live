"use client";

import { JOB_ORDER_SOURCES, JOB_ORDER_SOURCE_LABEL, type JobOrderSource } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { LogDialog, LogForm, text } from "@/components/business-center/common";
import { Field } from "@/components/customer-form";
import { ReportingTable, ReportingTenant, type ReportingScope } from "@/components/reporting/common";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import { qs, today } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Target = { id: string; month: string; planFamily: string; source: JobOrderSource; target: number };
const path = "/activation-targets";

export function ActivationTargetsPanel() {
  return <ReportingTenant title="Activation targets">{(scope) => <ActivationTargets scope={scope} />}</ReportingTenant>;
}

function ActivationTargets({ scope }: { scope: ReportingScope }) {
  const id = useId();
  const me = useMe();
  const currentMonth = today(scope.timezone).slice(0, 7);
  const [year, setYear] = useState(() => Number(currentMonth.slice(0, 4)));
  const [editor, setEditor] = useState<Target | "new" | null>(null);
  const params = { year, tenantId: scope.tenantId };
  const targets = useQuery({ queryKey: [path, params], queryFn: () => api<Target[]>("GET", `${path}${qs(params)}`) });
  const mayEdit = can(me, "SETTINGS", "U");
  const region = useRef<HTMLDivElement>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          setYear(Number(new FormData(event.currentTarget).get("year")));
        }}>
          <Field label="Year" htmlFor={id}>
            <Input id={id} name="year" className="w-28" type="number" defaultValue={year} min={2000} max={9999} required />
          </Field>
          <Button type="submit" variant="outline">Show year</Button>
        </form>
        {can(me, "SETTINGS", "C") && <Button onClick={() => setEditor("new")}>New target</Button>}
      </div>
      <div ref={region} tabIndex={-1} className="outline-none">
      {targets.isError ? <LoadError error={targets.error} onRetry={() => void targets.refetch()} focusAfter={() => region.current} /> : targets.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">Loading activation targets…</p>
      ) : (
        <ReportingTable title={`Activation targets for ${year}`} headings={["Month", "Plan family", "Source", "Target", ...(mayEdit ? [""] : [])]}
          empty="No activation targets for this year."
          rows={targets.data.map((row) => ({
            key: row.id,
            cells: [
              row.month.slice(0, 7), row.planFamily, JOB_ORDER_SOURCE_LABEL[row.source], row.target.toLocaleString("en-PH"),
              ...(mayEdit ? [<Button key="edit" variant="outline" size="sm" onClick={() => setEditor(row)}>Edit target</Button>] : []),
            ],
          }))} />
      )}
      </div>
      {editor && <TargetEditor target={editor === "new" ? undefined : editor} year={year}
        month={currentMonth.startsWith(`${year}-`) ? currentMonth : `${year}-01`}
        tenantId={scope.tenantId} close={() => setEditor(null)} />}
    </div>
  );
}

function TargetEditor({ target, year, month, tenantId, close }: {
  target?: Target;
  year: number;
  month: string;
  tenantId?: string;
  close: () => void;
}) {
  const id = useId();
  const plans = useQuery({
    queryKey: ["/plans", { includeInactive: true, tenantId }],
    queryFn: () => api<{ family: string }[]>("GET", `/plans${qs({ includeInactive: true, tenantId })}`),
    enabled: !target,
  });
  const families = [...new Map(plans.data?.map(({ family }) => [family.toLowerCase(), family])).values()]
    .sort((a, b) => a.localeCompare(b));

  return (
    <LogDialog title={target ? "Edit activation target" : "New activation target"}
      description={target ? `${target.month.slice(0, 7)} · ${target.planFamily} · ${JOB_ORDER_SOURCE_LABEL[target.source]}` : "Set a monthly activation count for a plan family and job order source."}
      close={close}>
      {!target && plans.isError && <LoadError error={plans.error} onRetry={() => void plans.refetch()} />}
      <LogForm path={target ? `${path}/${target.id}` : path} method={target ? "PATCH" : "POST"} close={close}
        disabled={!target && (!families.length || plans.isError)} refresh={["dashboards"]} success="Activation target saved."
        serialize={(form) => {
          const value = Number(text(form, "target"));
          return target ? { target: value } : { target: value, month: text(form, "month"), planFamily: text(form, "family"), source: text(form, "source"), tenantId };
        }}>
        {!target && <>
          <Field label="Month" htmlFor={`${id}-month`}>
            <Select name="month" defaultValue={month} required>
              <SelectTrigger id={`${id}-month`} className="w-full">
                <SelectValue placeholder="Choose a month" />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((name, i) => <SelectItem key={name} value={`${year}-${String(i + 1).padStart(2, "0")}`}>{name} {year}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Plan family" htmlFor={`${id}-family`}>
            <NativeSelect id={`${id}-family`} name="family" className="w-full!" defaultValue="" required>
              <NativeSelectOption value="" disabled>{plans.isError ? "Plan families could not be loaded" : plans.isPending ? "Loading plans…" : families.length ? "Choose a plan family" : "No plan families available"}</NativeSelectOption>
              {families.map((family) => <NativeSelectOption key={family}>{family}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field label="Source" htmlFor={`${id}-source`}>
            <NativeSelect id={`${id}-source`} name="source" className="w-full!" defaultValue="" required>
              <NativeSelectOption value="" disabled>Choose a source</NativeSelectOption>
              {JOB_ORDER_SOURCES.map((source) => <NativeSelectOption key={source} value={source}>{JOB_ORDER_SOURCE_LABEL[source]}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
        </>}
        <Field label="Target activations" htmlFor={`${id}-target`}>
          <Input id={`${id}-target`} name="target" type="number" min={0} max={2147483647} defaultValue={target?.target} required />
        </Field>
      </LogForm>
    </LogDialog>
  );
}
