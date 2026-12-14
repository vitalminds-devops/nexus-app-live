"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  requiredSarFields, SAR_ACKNOWLEDGMENT, SAR_DATE_FIELDS, SAR_LONG_FIELDS, SAR_OPTIONS, SAR_SECTIONS, SAR_TIME_FIELDS, sarLabel,
  type SarField, type SarFields, type SarReport, type SarView,
} from "@nexus/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { materialDraft, materialInput, SarMaterialsEditor, type SarMaterialDraft } from "@/components/sar-materials-editor";
import { SarSignaturePad } from "@/components/sar-signature-pad";
import { ApiError, api, downloadFile } from "@/lib/api";

const NO_SIGNATURES = { engineerSignature: "", customerSignature: "" };

export function JobOrderSar({ jobOrderId }: { jobOrderId: string }) {
  const path = `/job-orders/${jobOrderId}/sar`;
  const queryKey = ["sar", jobOrderId];
  const cache = useQueryClient();
  const query = useQuery({ queryKey, queryFn: () => api<SarView>("GET", path), retry: false, staleTime: 0, refetchOnMount: "always" });
  const [edit, setEdit] = useState<SarView>();
  // Where focus goes when the form closes or Retry succeeds: the Create, Correct or Download button that replaces it.
  const focusAction = useRef(false);
  const actionRef = (button: HTMLButtonElement | null) => {
    if (button && focusAction.current) {
      focusAction.current = false;
      button.focus();
    }
  };
  const download = useMutation({ mutationFn: (number: string) => downloadFile(`${path}/pdf`, `${number}.pdf`) });

  const accessLost = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  if (accessLost) return <p role="alert" className="text-sm text-destructive">The SAR is unavailable for this assignment.</p>;
  if (edit) return <SarForm
    path={path} view={edit} onCancel={() => { focusAction.current = true; setEdit(undefined); void query.refetch(); }}
    onSaved={(report) => { focusAction.current = true; cache.setQueryData<SarView>(queryKey, { ...edit, report }); setEdit(undefined); }}
  />;
  if (query.isError) return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
    The SAR could not be loaded.
    <Button type="button" variant="outline" className="h-11" disabled={query.isFetching} onClick={() => { focusAction.current = true; void query.refetch(); }}>Retry</Button>
  </div>;
  if (query.isPending || !query.isFetchedAfterMount) return <p role="status" className="text-sm text-muted-foreground">Loading SAR…</p>;
  const view = query.data;
  const { report, canSubmit } = view;

  return (
    <section className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Service Acceptance Report</h3>
          {report ? <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
            <span>{report.number}</span><span>Revision {report.revision}</span>
          </div> : <p className="text-sm text-muted-foreground">No SAR has been submitted.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {report && <Button type="button" variant="outline" className="h-11" ref={canSubmit ? undefined : actionRef} disabled={download.isPending} onClick={() => download.mutate(report.number)}>Download PDF</Button>}
          {canSubmit && <Button type="button" className="h-11" ref={actionRef} onClick={() => setEdit(view)}>{report ? "Correct SAR" : "Create SAR"}</Button>}
        </div>
      </div>
      {download.isError && <p role="alert" className="text-sm text-destructive">{download.error.message}</p>}
      {report && <ReportDetails report={report} />}
    </section>
  );
}

function ReportDetails({ report }: { report: SarReport }) {
  return <>
    {Object.entries(SAR_SECTIONS).map(([title, keys]) => {
      const present = keys.filter((key) => report.fields[key]);
      const materials = title === "Materials and equipment" ? report.materials : [];
      if (!present.length && !materials.length) return null;
      return <section key={title} className="min-w-0 border-t pt-3">
        <h4 className="mb-2 text-sm font-semibold">{title}</h4>
        {present.length > 0 && <dl className="grid gap-3 sm:grid-cols-2">
          {present.map((key) => <div key={key} className={SAR_LONG_FIELDS.includes(key) ? "min-w-0 sm:col-span-2" : "min-w-0"}>
            <dt className="text-xs text-muted-foreground">{sarLabel(key)}</dt>
            <dd className="text-sm break-words whitespace-pre-wrap">{report.fields[key]}</dd>
          </div>)}
        </dl>}
        {materials.length > 0 && <ul className="mt-2 divide-y rounded-md border text-sm">
          {materials.map((row, index) => <li className="p-2 break-words" key={`${row.materialId}-${index}`}>
            <p>{row.material.code} · {row.material.name} · {row.quantity} {row.material.unit}</p>
            {row.newSerial && <p className="text-muted-foreground">New serial {row.newSerial}</p>}
            {row.oldSerial && <p className="text-muted-foreground">Old serial {row.oldSerial} {row.oldMaterial?.code}</p>}
            {row.reelNumber && <p className="text-muted-foreground">Reel {row.reelNumber} · {row.startMeter} m to {row.endMeter} m</p>}
          </li>)}
        </ul>}
      </section>;
    })}
  </>;
}

function SarForm({ path, view, onCancel, onSaved }: { path: string; view: SarView; onCancel: () => void; onSaved: (report: SarReport) => void }) {
  const [fields, setFields] = useState<Partial<SarFields>>(view.report?.fields ?? view.defaults);
  const [materials, setMaterials] = useState<SarMaterialDraft[]>(() => view.report?.materials.map((row, index) => materialDraft(index + 1, row)) ?? []);
  const [signatures, setSignatures] = useState(NO_SIGNATURES);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const prefix = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  // A ref, not isPending: submits in the same frame would all see isPending false.
  const saving = useRef(false);
  const required = requiredSarFields(fields);
  // The form replaces the button that opened it: start the user at its heading.
  useEffect(() => heading.current?.focus(), []);
  const save = useMutation({
    mutationFn: (data: object) => api<SarReport>("PUT", path, data),
    onSuccess: onSaved,
    onSettled: () => {
      saving.current = false;
    },
    onError: (error) => {
      const body = error instanceof ApiError ? error.body as { fields?: Record<string, string> } | undefined : undefined;
      setIssues(body?.fields ?? {});
      setMessage(body?.fields ? "Review the highlighted fields and signatures before submitting." : error.message);
    },
  });

  function changeField(field: SarField, value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setSignatures(NO_SIGNATURES);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const errors: Record<string, string> = {};
    for (const key of required) if (!fields[key]?.trim()) errors[key] = "This field is required.";
    if (!signatures.engineerSignature) errors.engineerSignature = "Draw the engineer signature.";
    if (!signatures.customerSignature) errors.customerSignature = "Draw the customer signature.";
    const lines = materials.map(materialInput);
    const invalidMaterial = lines.findIndex((line) => !line || !Number.isFinite(line.quantity) || line.quantity <= 0);
    setIssues(errors);
    if (Object.keys(errors).length || invalidMaterial >= 0) {
      setMessage(invalidMaterial >= 0 ? `Complete the material details for row ${invalidMaterial + 1}.` : "Review the highlighted fields and signatures before submitting.");
      return;
    }
    setMessage("");
    saving.current = true;
    save.mutate({ expectedRevision: view.report?.revision ?? 0, fields, materials: lines, ...signatures });
  }

  return (
    <form noValidate onSubmit={submit} className="grid min-w-0 gap-4">
      <h3 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">{view.report ? "Correct Service Acceptance Report" : "Service Acceptance Report"}</h3>
      <fieldset disabled={save.isPending} className="grid min-w-0 gap-5">
        {Object.entries(SAR_SECTIONS).map(([title, keys]) => <fieldset key={title} className="grid min-w-0 gap-3 rounded-md border px-3 pb-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-semibold">{title}</legend>
          {keys.map((key) => {
            const id = `${prefix}-${key}`;
            const options = SAR_OPTIONS[key];
            const long = SAR_LONG_FIELDS.includes(key);
            const type = SAR_DATE_FIELDS.includes(key) ? "date" : SAR_TIME_FIELDS.includes(key) ? "time" : "text";
            const input = {
              id, value: fields[key] ?? "", required: required.includes(key),
              "aria-invalid": !!issues[key], "aria-describedby": issues[key] ? `${id}-error` : undefined,
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => changeField(key, event.target.value),
            };
            return <div key={key} className={`grid min-w-0 content-start gap-1 ${long ? "sm:col-span-2" : ""}`}>
              <label htmlFor={id} className="text-sm font-medium">{sarLabel(key)}</label>
              {options ? <NativeSelect {...input} className="w-full! [&>select]:min-h-11">
                <NativeSelectOption value="">Choose an option</NativeSelectOption>
                {options.map((option) => <NativeSelectOption key={option} value={option}>{option}</NativeSelectOption>)}
              </NativeSelect> : long ? <Textarea {...input} rows={3} maxLength={10000} /> : <Input {...input} type={type} className="h-11" maxLength={255} step={type === "time" ? "1" : undefined} />}
              {issues[key] && <p id={`${id}-error`} className="text-sm text-destructive">{issues[key]}</p>}
            </div>;
          })}
          {title === "Materials and equipment" && <div className="min-w-0 sm:col-span-2">
            <SarMaterialsEditor path={path} rows={materials} onChange={(rows) => { setMaterials(rows); setSignatures(NO_SIGNATURES); }} />
          </div>}
        </fieldset>)}
        <p className="text-sm text-muted-foreground">{SAR_ACKNOWLEDGMENT}</p>
        <SarSignaturePad label="Engineer signature" value={signatures.engineerSignature} onChange={(value) => setSignatures((current) => ({ ...current, engineerSignature: value }))} disabled={save.isPending} error={issues.engineerSignature} />
        <SarSignaturePad label="Customer signature" value={signatures.customerSignature} onChange={(value) => setSignatures((current) => ({ ...current, customerSignature: value }))} disabled={save.isPending} error={issues.customerSignature} />
        <p className="text-sm text-muted-foreground">Changing report details clears both signatures.</p>
        {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="h-11">{save.isPending ? "Submitting…" : "Submit signed SAR"}</Button>
          <Button type="button" variant="outline" className="h-11" onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
