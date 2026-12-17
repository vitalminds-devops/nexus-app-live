"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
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
import { userKeyOf, type SarDraft, type SarSave } from "@/lib/offline/db";
import { offlineRead } from "@/lib/offline/reads";
import { discardSarDraft, discardSarSave, loadSarDraft, queueSarSave, sarSave, saveSarDraft } from "@/lib/offline/sar";
import { useMe } from "@/lib/session";

const NO_SIGNATURES = { engineerSignature: "", customerSignature: "" };

// What a technician is told about a signed SAR waiting on the phone (0013 § 20). Nothing is lost silently.
const SAVE_NOTICE: Record<NonNullable<SarSave["refused"]> | "queued", string> = {
  queued: "This signed SAR is saved on this phone and will be sent when you have signal.",
  "past-dispatch-day":
    "This SAR can no longer be sent from your account: the dispatch day has passed or the job order was reassigned. Your draft is kept on this phone. Contact Dispatch.",
  changed: "This SAR was changed by someone else before yours was sent. Your draft is kept on this phone: open it, check it and sign again.",
  invalid: "This SAR was not accepted. Your draft is kept on this phone: open it and correct it.",
};

export function JobOrderSar({ jobOrderId }: { jobOrderId: string }) {
  const path = `/job-orders/${jobOrderId}/sar`;
  const queryKey = ["sar", jobOrderId];
  const cache = useQueryClient();
  const me = useMe();
  // Only technicians' SARs are kept on the device for working without signal.
  const userKey = me.role === "TECHNICIAN" ? userKeyOf(me.id, me.tenantId) : null;
  const query = useQuery({
    queryKey,
    queryFn: () => offlineRead(userKey, `sar:${jobOrderId}`, () => api<SarView>("GET", path)),
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
    // Run even when the browser says it's offline: the read falls back to what the phone saved.
    networkMode: "offlineFirst",
  });
  const waiting = useQuery({
    queryKey: ["sar", jobOrderId, "on-phone"],
    queryFn: async () => (userKey ? ((await sarSave(userKey, jobOrderId)) ?? null) : null),
    enabled: !!userKey,
    networkMode: "always",
  });
  const [edit, setEdit] = useState<{ view: SarView; draft?: SarDraft }>();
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
  const openForm = async (view: SarView) => {
    const draft = userKey ? await loadSarDraft(userKey, jobOrderId).catch(() => undefined) : undefined;
    // A draft for an older revision is stale: the server moved on, so start from what it has now.
    setEdit({ view, draft: draft?.revision === (view.report?.revision ?? 0) ? draft : undefined });
  };
  if (edit) return <SarForm
    path={path} view={edit.view} draft={edit.draft} userKey={userKey} jobOrderId={jobOrderId}
    onCancel={() => { focusAction.current = true; setEdit(undefined); void query.refetch(); }}
    onSaved={(report) => { focusAction.current = true; cache.setQueryData<SarView>(queryKey, { ...edit.view, report }); setEdit(undefined); void waiting.refetch(); }}
    onQueued={() => { focusAction.current = true; setEdit(undefined); void waiting.refetch(); }}
  />;
  if (query.isError) return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
    The SAR could not be loaded.
    <Button type="button" variant="outline" className="h-11" disabled={query.isFetching} onClick={() => { focusAction.current = true; void query.refetch(); }}>Retry</Button>
  </div>;
  if (query.isPending || !query.isFetchedAfterMount) return <p role="status" className="text-sm text-muted-foreground">Loading SAR…</p>;
  const view = query.data;
  const { report, canSubmit } = view;
  const onPhone = waiting.data;
  const discard = async () => {
    if (!userKey) return;
    await discardSarSave(userKey, jobOrderId);
    void waiting.refetch();
  };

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
          {canSubmit && !onPhone && <Button type="button" className="h-11" ref={actionRef} onClick={() => void openForm(view)}>{report ? "Correct SAR" : "Create SAR"}</Button>}
        </div>
      </div>
      {download.isError && <p role="alert" className="text-sm text-destructive">{download.error.message}</p>}
      {onPhone && <div role={onPhone.refused ? "alert" : "status"} className={`grid gap-2 rounded-md border p-3 text-sm ${onPhone.refused ? "border-destructive text-destructive" : ""}`}>
        <p>{SAVE_NOTICE[onPhone.refused ?? "queued"]}</p>
        {onPhone.refused === "invalid" && onPhone.error && <p>{onPhone.error}</p>}
        <div className="flex flex-wrap gap-2">
          {onPhone.refused && onPhone.refused !== "past-dispatch-day" && canSubmit && <Button type="button" variant="outline" className="h-11" onClick={() => void openForm(view)}>Open draft</Button>}
          <Button type="button" variant="destructive" className="h-11" onClick={() => void discard()}>{onPhone.refused ? "Delete draft from this phone" : "Delete unsent SAR from this phone"}</Button>
        </div>
      </div>}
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

interface SarFormProps {
  path: string;
  view: SarView;
  /** The form as last typed on this phone, if any (0013 § 20). */
  draft?: SarDraft;
  /** Set for technicians: drafts are saved on the phone and a submit without signal is queued. */
  userKey: string | null;
  jobOrderId: string;
  onCancel: () => void;
  onSaved: (report: SarReport) => void;
  onQueued: () => void;
}

function SarForm({ path, view, draft, userKey, jobOrderId, onCancel, onSaved, onQueued }: SarFormProps) {
  const [fields, setFields] = useState<Partial<SarFields>>(() => (draft?.fields as Partial<SarFields> | undefined) ?? view.report?.fields ?? view.defaults);
  const [materials, setMaterials] = useState<SarMaterialDraft[]>(() => (draft?.materials as SarMaterialDraft[] | undefined) ?? view.report?.materials.map((row, index) => materialDraft(index + 1, row)) ?? []);
  const [signatures, setSignatures] = useState(draft?.signatures ?? NO_SIGNATURES);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const prefix = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  // A ref, not isPending: submits in the same frame would all see isPending false.
  const saving = useRef(false);
  const required = requiredSarFields(fields);
  // The form replaces the button that opened it: start the user at its heading.
  useEffect(() => heading.current?.focus(), []);
  // Guide 9.5: the draft is saved on the phone 500 ms after each change, and at once when the form closes, so closing
  // the sheet or reloading loses nothing. Cancel and a sent SAR end it instead.
  const revision = view.report?.revision ?? 0;
  const latest = useRef({ fields, materials, signatures });
  const finished = useRef(false);
  const keepDraft = useCallback(() => {
    if (!userKey || finished.current) return Promise.resolve();
    const { fields, materials, signatures } = latest.current;
    return saveSarDraft({ userKey, jobOrderId, revision, fields: fields as Record<string, string>, materials, signatures }).catch(() => undefined);
  }, [userKey, jobOrderId, revision]);
  useEffect(() => {
    latest.current = { fields, materials, signatures };
    const timer = setTimeout(() => void keepDraft(), 500);
    return () => clearTimeout(timer);
  }, [fields, materials, signatures, keepDraft]);
  useEffect(() => () => void keepDraft(), [keepDraft]);
  const save = useMutation({
    // Never paused while offline: without signal a technician's submit is queued on the phone instead.
    networkMode: "always",
    mutationFn: async (data: { expectedRevision: number } & Record<string, unknown>): Promise<SarReport | "queued"> => {
      try {
        return await api<SarReport>("PUT", path, data);
      } catch (e) {
        // No answer from the server: a technician's signed SAR waits on the phone (it throws if the phone can't store it).
        if (!userKey || e instanceof ApiError) throw e;
        await keepDraft();
        await queueSarSave(userKey, jobOrderId, data);
        finished.current = true;
        return "queued";
      }
    },
    onSuccess: (result) => {
      if (result === "queued") return onQueued();
      finished.current = true;
      if (userKey) void discardSarSave(userKey, jobOrderId).catch(() => undefined);
      onSaved(result);
    },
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
          <Button type="button" variant="outline" className="h-11" onClick={() => {
            // Cancel throws the edits away; only closing the sheet or the app keeps the draft.
            finished.current = true;
            if (userKey) void discardSarDraft(userKey, jobOrderId).catch(() => undefined);
            onCancel();
          }}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
