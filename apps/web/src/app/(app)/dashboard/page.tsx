"use client";

import { CALL_STATUS_LABEL, JOB_ORDER_SOURCE_LABEL, JOB_ORDER_STATUS_LABEL, SURVEY_RATING_FIELDS, permissionScope, type CallStatus, type JobOrderSource, type JobOrderStatus, type Module } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { AccessDenied } from "@/components/app-recovery";
import { FormError } from "@/components/business-center/common";
import { PageHeader } from "@/components/page-header";
import { DateRangeFields, ReportingTable, ReportingTenant, monthToDate, rangeError, readRange, type DateRange, type ReportingScope } from "@/components/reporting/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import { date, money, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

const dashboards = [
  { id: "sales", label: "Sales", module: "SALES" },
  { id: "dispatch", label: "Dispatch", module: "DISPATCH" },
  { id: "business-center", label: "Business Center", module: "BUSINESS_CENTER" },
] as const satisfies readonly { id: string; label: string; module: Module }[];
type Dashboard = typeof dashboards[number];

type SalesCounts = { closeDeals: number; activations: number; points: number };
type Sales = {
  totals: SalesCounts;
  byPlanFamily: (SalesCounts & { planFamily: string })[];
  bySource: { source: string; closeDeals: number }[];
  byAgent: (SalesCounts & { agentId: string | null; name: string })[];
  daily: { day: string; closeDeals: number; activations: number }[];
  targets: { month: string; plan_family: string; source: JobOrderSource; target: number | null; activations: number; variance: number | null }[];
};
type Dispatch = {
  backlog: { status: JobOrderStatus; count: number }[];
  perDay: { day: string; dispatched: number }[];
  results: { result: JobOrderStatus | "OPEN"; count: number }[];
  byCrew: { crew: string; dispatched: number; completed: number }[];
};
type BusinessCenter = {
  communication: { byChannel: { channel: string; count: number }[]; byStatus: { status: string; count: number }[] };
  outbound: { callType: string; callStatus: CallStatus; count: number }[];
  surveys: { byStatus: { type: string; callStatus: CallStatus; count: number }[]; ratings: { type: string; question: number; average: number }[] };
  cx: { category: string; count: number }[];
  openOutages: number | null;
  collections: { day: string; net: string }[] | null;
};

const count = (value: number) => value.toLocaleString("en-PH");
// SQL returns calendar days, so format their labels without shifting them to another day.
const dayLabel = (day: string) => date(day, "UTC");
const salesCounts = (row: SalesCounts) => [count(row.closeDeals), count(row.activations), count(row.points)];
const surveyLabel = (type: string) => type === "PIS" ? "Post-installation" : "Post-repair";
const communicationStatus: Record<string, string> = {
  RESOLVED: "Resolved", CALLBACK: "Callback", FOR_JO: "For job order", FOR_REQUEST: "For request",
};

export default function DashboardPage() {
  const me = useMe();
  if (!can(me, "REPORTS", "R")) return <AccessDenied />;
  const available = dashboards.filter(({ module }) => can(me, module, "R"));
  if (!available.length) return <PageHeader title="Dashboard" description="Your role has no dashboard data modules enabled." />;
  return <ReportingTenant title="Dashboard">{(scope) => <DashboardContent scope={scope} available={available} />}</ReportingTenant>;
}

function DashboardContent({ scope, available }: { scope: ReportingScope; available: Dashboard[] }) {
  const [range, setRange] = useState(() => monthToDate(scope.timezone));
  const [error, setError] = useState("");
  const me = useMe();
  const ownSales = permissionScope(me.role, "SALES", "R") === "own";
  const params = { ...range, tenantId: scope.tenantId };

  return (
    <>
      <PageHeader title="Dashboard" description={`Calendar days in ${scope.timezone}, inclusive.`} />
      <form className="mb-5 flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        const next = readRange(new FormData(event.currentTarget));
        const message = rangeError(next);
        setError(message);
        if (!message) setRange(next);
      }}>
        <DateRangeFields initial={range} />
        <Button type="submit" variant="outline">Apply range</Button>
      </form>
      {error && <div className="mb-5"><FormError>{error}</FormError></div>}
      <Tabs key={available.map(({ id }) => id).join()} defaultValue={available[0].id} className="gap-5">
        <div className="overflow-x-auto overflow-y-hidden border-b">
          <TabsList variant="line" aria-label="Dashboards">
            {available.map(({ id, label }) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}
          </TabsList>
        </div>
        <TabsContent value="sales">
          {available.some(({ id }) => id === "sales") && <DashboardData<Sales> path="/dashboards/sales" params={params}>
            {(data) => <SalesDashboard data={data} own={ownSales} />}
          </DashboardData>}
        </TabsContent>
        <TabsContent value="dispatch">
          {available.some(({ id }) => id === "dispatch") && <DashboardData<Dispatch> path="/dashboards/dispatch" params={params}>{(data) => <DispatchDashboard data={data} />}</DashboardData>}
        </TabsContent>
        <TabsContent value="business-center">
          {available.some(({ id }) => id === "business-center") && <DashboardData<BusinessCenter> path="/dashboards/business-center" params={params}>{(data) => <BusinessCenterDashboard data={data} />}</DashboardData>}
        </TabsContent>
      </Tabs>
    </>
  );
}

function DashboardData<T>({ path, params, children }: {
  path: string;
  params: DateRange & { tenantId?: string };
  children: (data: T) => ReactNode;
}) {
  const query = useQuery({ queryKey: ["dashboards", path, params], queryFn: () => api<T>("GET", `${path}${qs({ ...params })}`) });
  const region = useRef<HTMLDivElement>(null);
  // The tab panel is focusable (Radix) and stays when Retry is replaced by the data.
  if (query.isError) return <div ref={region}><LoadError error={query.error} onRetry={() => void query.refetch()} focusAfter={() => region.current?.closest<HTMLElement>("[role=tabpanel]")} /></div>;
  if (query.isPending) return <p role="status" className="text-sm text-muted-foreground">Loading dashboard…</p>;
  return children(query.data);
}

function Metric({ title, value }: { title: string; value: number }) {
  return <Card className="gap-2">
    <CardHeader><CardTitle className="text-sm text-muted-foreground">{title}</CardTitle></CardHeader>
    <CardContent className="text-3xl font-semibold tabular-nums">{count(value)}</CardContent>
  </Card>;
}

function SalesDashboard({ data, own }: { data: Sales; own: boolean }) {
  return <div className="space-y-4">
    {own && <p className="text-sm text-muted-foreground">Your assigned sales activity</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <Metric title="Close deals" value={data.totals.closeDeals} />
      <Metric title="Activations" value={data.totals.activations} />
      <Metric title="Plan points" value={data.totals.points} />
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <ReportingTable title="Daily sales" headings={["Day", "Close deals", "Activations"]}
        rows={data.daily.map((row) => ({ key: row.day, cells: [dayLabel(row.day), count(row.closeDeals), count(row.activations)] }))} />
      <ReportingTable title="By plan family" headings={["Plan family", "Close deals", "Activations", "Points"]}
        rows={data.byPlanFamily.map((row) => ({ key: row.planFamily, cells: [row.planFamily, ...salesCounts(row)] }))} />
      <ReportingTable title="Close deals by sales source" headings={["Sales source", "Close deals"]}
        rows={data.bySource.map((row) => ({ key: row.source, cells: [row.source, count(row.closeDeals)] }))} />
      {!own && <ReportingTable title="Top agents" headings={["Agent", "Close deals", "Activations", "Points"]}
        rows={data.byAgent.map((row) => ({ key: row.agentId ?? "unassigned", cells: [row.name.trim() || "Unassigned", ...salesCounts(row)] }))} />}
    </div>
    {!own && <>
      <p className="text-sm text-muted-foreground">Targets are set for the full month. Actuals use the selected days.</p>
      <ReportingTable title="Activation targets vs actual" headings={["Month", "Plan family", "Source", "Target", "Activations", "Variance"]}
        rows={data.targets.map((row) => ({
          key: JSON.stringify([row.month, row.plan_family, row.source]),
          cells: [row.month, row.plan_family, JOB_ORDER_SOURCE_LABEL[row.source], row.target === null ? "—" : count(row.target), count(row.activations), row.variance === null ? "—" : count(row.variance)],
        }))} />
    </>}
  </div>;
}

function DispatchDashboard({ data }: { data: Dispatch }) {
  return <div className="grid gap-4 lg:grid-cols-2">
    <ReportingTable title="Current backlog" headings={["Status", "Job orders"]} empty="No job orders in the backlog."
      rows={data.backlog.map((row) => ({ key: row.status, cells: [JOB_ORDER_STATUS_LABEL[row.status], count(row.count)] }))} />
    <ReportingTable title="Dispatches by day" headings={["Day", "Dispatches"]}
      rows={data.perDay.map((row) => ({ key: row.day, cells: [dayLabel(row.day), count(row.dispatched)] }))} />
    <ReportingTable title="Dispatch results" headings={["Result", "Dispatches"]}
      rows={data.results.map((row) => ({ key: row.result, cells: [row.result === "OPEN" ? "Open" : JOB_ORDER_STATUS_LABEL[row.result], count(row.count)] }))} />
    <ReportingTable title="Dispatches by crew" headings={["Crew", "Dispatches", "Completed"]}
      rows={data.byCrew.map((row) => ({ key: row.crew, cells: [row.crew, count(row.dispatched), count(row.completed)] }))} />
  </div>;
}

function BusinessCenterDashboard({ data }: { data: BusinessCenter }) {
  const me = useMe();
  return <div className="grid gap-4 lg:grid-cols-2">
    {data.openOutages !== null && can(me, "NETWORK", "R") && (
      <Metric title="Current open outages" value={data.openOutages} />
    )}
    <ReportingTable title="Communication by channel" headings={["Channel", "Logs"]}
      rows={data.communication.byChannel.map((row) => ({ key: row.channel, cells: [row.channel, count(row.count)] }))} />
    <ReportingTable title="Communication by status" headings={["Status", "Logs"]}
      rows={data.communication.byStatus.map((row) => ({ key: row.status, cells: [communicationStatus[row.status], count(row.count)] }))} />
    <ReportingTable title="Outbound calls" headings={["Type", "Outcome", "Calls"]}
      rows={data.outbound.map((row) => ({ key: `${row.callType}-${row.callStatus}`, cells: [row.callType, CALL_STATUS_LABEL[row.callStatus], count(row.count)] }))} />
    <ReportingTable title="Survey calls" headings={["Survey", "Outcome", "Calls"]}
      rows={data.surveys.byStatus.map((row) => ({ key: `${row.type}-${row.callStatus}`, cells: [surveyLabel(row.type), CALL_STATUS_LABEL[row.callStatus], count(row.count)] }))} />
    <ReportingTable title="Survey ratings" headings={["Survey", "Question", "Average"]}
      rows={data.surveys.ratings.map((row) => ({ key: `${row.type}-${row.question}`, cells: [surveyLabel(row.type), SURVEY_RATING_FIELDS[row.question - 1]?.label ?? row.question, row.average] }))} />
    <ReportingTable title="Customer experience by category" headings={["Category", "Logs"]}
      rows={data.cx.map((row) => ({ key: row.category, cells: [row.category, count(row.count)] }))} />
    {data.collections && can(me, "COLLECTIONS", "R") && (
      <ReportingTable title="Daily collections" headings={["Day", "Net collection"]}
        rows={data.collections.map((row) => ({ key: row.day, cells: [dayLabel(row.day), money(row.net)] }))} />
    )}
  </div>;
}
