"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useId, useRef, useState } from "react";
import { AccessDenied } from "@/components/app-recovery";
import { FormError } from "@/components/business-center/common";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { DateRangeFields, ReportingTable, ReportingTenant, monthToDate, rangeError, readRange, type ReportingScope } from "@/components/reporting/common";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, downloadFile } from "@/lib/api";
import { dateTime, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

type ReportType = { type: string; title: string; range: boolean };
type ReportJob = {
  id: string;
  type: string;
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
  createdAt: string;
  params: { from?: string; to?: string };
  error: string | null;
  rowCount: number | null;
};

const statusLabel = { QUEUED: "Queued", RUNNING: "Running", DONE: "Ready", FAILED: "Failed" };
const active = (job: ReportJob) => job.status === "QUEUED" || job.status === "RUNNING";

export default function ReportsPage() {
  const me = useMe();
  if (!can(me, "REPORTS", "R")) return <AccessDenied />;
  return <ReportingTenant title="Reports">{(scope) => <ReportsContent scope={scope} />}</ReportingTenant>;
}

function ReportsContent({ scope }: { scope: ReportingScope }) {
  const id = useId();
  const qc = useQueryClient();
  const [selection, setSelection] = useState("");
  const [validation, setValidation] = useState("");
  const queueing = useRef(false);
  const typesRegion = useRef<HTMLDivElement>(null);
  const jobsRegion = useRef<HTMLDivElement>(null);
  const types = useQuery({ queryKey: ["report-types"], queryFn: () => api<ReportType[]>("GET", "/reports/types") });
  const selected = types.data?.find((type) => type.type === selection) ?? types.data?.[0];
  const jobsKey = ["reports", scope.tenantId];
  const jobs = useQuery({
    queryKey: jobsKey,
    queryFn: () => api<ReportJob[]>("GET", `/reports${qs({ tenantId: scope.tenantId })}`),
    refetchInterval: (query) => query.state.data?.some(active) ? 2000 : false,
  });
  const generate = useMutation({
    mutationFn: (body: object) => api<ReportJob>("POST", "/reports", body),
    onSuccess: (job) => {
      qc.setQueryData<ReportJob[]>(jobsKey, (previous) => [job, ...(previous ?? []).filter((row) => row.id !== job.id)].slice(0, 50));
      void qc.invalidateQueries({ queryKey: jobsKey });
    },
    onSettled: () => { queueing.current = false; },
  });
  const download = useMutation({
    mutationFn: (job: ReportJob) => {
      const suffix = job.params.from ? `${job.params.from}-${job.params.to}` : job.createdAt.slice(0, 10);
      return downloadFile(`/reports/${job.id}/file`, `${job.type}-${suffix}.xlsx`);
    },
  });
  const typeNames = new Map(types.data?.map((type) => [type.type, type.title]));

  return (
    <>
      <PageHeader title="Reports" description={`Generate Excel workbooks using calendar days in ${scope.timezone}.`} />
      <div className="space-y-5">
        <div ref={typesRegion} tabIndex={-1} className="outline-none">
        {types.isError ? <LoadError error={types.error} onRetry={() => void types.refetch()} focusAfter={() => typesRegion.current} /> : (
          <Card>
            <CardContent>
              {types.isPending && <p role="status" className="text-sm text-muted-foreground">Loading report types…</p>}
              {types.data?.length === 0 && <p className="text-sm text-muted-foreground">No report types are available for your role.</p>}
              {selected && <form onSubmit={(event) => {
                event.preventDefault();
                const range = selected.range ? readRange(new FormData(event.currentTarget)) : undefined;
                const message = range ? rangeError(range) : "";
                setValidation(message);
                if (message || queueing.current) return;
                queueing.current = true;
                generate.mutate({ type: selected.type, ...range, tenantId: scope.tenantId });
              }}>
                {(validation || generate.isError) && <div className="mb-4"><FormError>{validation || generate.error?.message}</FormError></div>}
                <div className="flex flex-wrap items-end gap-3">
                  <Field label="Report type" htmlFor={id}>
                    <NativeSelect id={id} value={selected.type} onChange={(event) => {
                      setSelection(event.target.value);
                      setValidation("");
                    }}>
                      {types.data?.map((type) => <NativeSelectOption key={type.type} value={type.type}>{type.title}</NativeSelectOption>)}
                    </NativeSelect>
                  </Field>
                  {selected.range && <DateRangeFields initial={monthToDate(scope.timezone)} />}
                  <Button type="submit" disabled={generate.isPending}>{generate.isPending ? "Queueing…" : "Generate Excel"}</Button>
                </div>
              </form>}
            </CardContent>
          </Card>
        )}
        </div>
        {download.isError && <FormError>{download.error.message}</FormError>}
        <div ref={jobsRegion} tabIndex={-1} className="outline-none">
        {jobs.isError ? <LoadError error={jobs.error} onRetry={() => void jobs.refetch()} focusAfter={() => jobsRegion.current} /> : jobs.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">Loading report requests…</p>
        ) : (
          <ReportingTable title="Recent report requests" headings={["Report", "Period", "Requested", "Status", "Rows", ""]}
            empty="Your report requests will appear here."
            rows={jobs.data.map((job) => {
              const title = typeNames.get(job.type);
              return {
                key: job.id,
                cells: [
                  title ?? job.type.replaceAll("_", " "),
                  job.params.from ? `${job.params.from} to ${job.params.to}` : "Snapshot",
                  dateTime(job.createdAt, scope.timezone),
                  <div key="status">
                    <Badge variant={job.status === "FAILED" ? "destructive" : job.status === "DONE" ? "secondary" : "outline"}>{statusLabel[job.status]}</Badge>
                    {job.error && <p className="mt-1 max-w-64 text-sm whitespace-normal text-destructive">{job.error}</p>}
                  </div>,
                  job.rowCount?.toLocaleString("en-PH") ?? "—",
                  job.status === "DONE" && title && (
                    <Button key="download" size="sm" variant="outline" disabled={download.isPending} onClick={() => download.mutate(job)} aria-label={`Download ${title} Excel`}>
                      <Download aria-hidden /> Excel
                    </Button>
                  ),
                ],
              };
            })} />
        )}
        </div>
      </div>
    </>
  );
}
