"use client";

import { LOCATION_TYPE_LABEL } from "@nexus/shared";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FormError } from "@/components/business-center/common";
import { PageHeader } from "@/components/page-header";
import { DateRangeFields, ReportingTable, ReportingTenant, monthToDate, rangeError, readRange, type ReportingScope } from "@/components/reporting/common";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { LoadError, Qty } from "@/components/warehouse/list-parts";
import { qs } from "@/lib/format";
import { useWarehouseQuery, type Overview } from "@/lib/warehouse";

const LINK = "rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";
const link = (href: string, label: ReactNode) => <Link href={href} className={LINK}>{label}</Link>;

export default function OverviewPage() {
  return <ReportingTenant title="Overview">{(scope) => <OverviewContent scope={scope} />}</ReportingTenant>;
}

function OverviewContent({ scope }: { scope: ReportingScope }) {
  const [range, setRange] = useState(() => monthToDate(scope.timezone));
  const [error, setError] = useState("");
  const query = useWarehouseQuery<Overview>("/dashboards/warehouse", { ...range });
  const data = query.data;

  return (
    <>
      <PageHeader title="Overview" description={`Stock now, and usage for calendar days in ${scope.timezone}, inclusive.`} />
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
      {query.isError ? (
        // Retry leaves the page: the current Warehouse tab takes focus first (DESIGN-SYSTEM § 6 Read failure).
        <LoadError error={query.error} onRetry={() => void query.refetch()} focusAfter={() => document.querySelector<HTMLElement>('nav[aria-label="Warehouse"] [aria-current="page"]')} />
      ) : !data ? (
        <p role="status" className="text-sm text-muted-foreground">Loading overview…</p>
      ) : (
        <Sections data={data} range={range} />
      )}
    </>
  );
}

function Sections({ data, range }: { data: Overview; range: { from: string; to: string } }) {
  const usageQuery = (materialId: string) => `/warehouse/usage${qs({ materialId, ...range })}`;
  const exceptions = data.exceptions && [
    ...data.exceptions.unreceivedPullOuts.map((row) => ({ key: `pull-out-${row.jobOrderId}`, kind: "Pull-out not received", joNumber: row.joNumber, detail: "No modem recorded" as ReactNode })),
    ...data.exceptions.swapsMissingProvenance.map((row, i) => ({
      key: `swap-${row.usageId}-${i}`, kind: "Swap without a recorded customer", joNumber: row.joNumber,
      detail: row.serialNo ? <span className="font-mono text-[13px]">{row.serialNo}</span> : "No serial recorded",
    })),
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ReportingTable title="Low and zero stock" headings={["Material", "State", "In warehouses", "Reorder level"]} empty="Nothing needs attention."
        rows={data.lowStock.map((row) => ({
          key: row.materialId,
          cells: [
            <span key="m">{link(`/warehouse/movements${qs({ materialId: row.materialId })}`, row.code)}<span className="block text-xs font-normal text-muted-foreground">{row.description}</span></span>,
            row.state === "ZERO" ? <StatusBadge key="s" tone="danger">Zero</StatusBadge> : <StatusBadge key="s" tone="warning">Low</StatusBadge>,
            <Qty key="q" n={row.onHand} unit={row.unit} />,
            row.reorderLevel === null ? "—" : <Qty key="r" n={row.reorderLevel} unit={row.unit} />,
          ],
        }))} />
      <ReportingTable title="Stock by location" headings={["Location", "Type", "Quantity", "Materials"]} empty="No stock on hand."
        rows={data.byLocation.map((row) => ({
          key: `${row.locationId}-${row.unit}`,
          cells: [link(`/warehouse/movements${qs({ locationId: row.locationId })}`, row.name), LOCATION_TYPE_LABEL[row.type], <Qty key="q" n={row.quantity} unit={row.unit} />, row.materials.toLocaleString("en-US")],
        }))} />
      {data.usage && (
        <ReportingTable title="Usage this period" headings={["Material", "Crew", "Used"]}
          rows={data.usage.map((row) => ({ key: `${row.materialId}-${row.locationId}-${row.unit}`, cells: [link(usageQuery(row.materialId), row.code), row.crew, <Qty key="q" n={row.used} unit={row.unit} />] }))} />
      )}
      {exceptions && (
        <ReportingTable title="Open exceptions" headings={["Exception", "Job order", "Detail"]} empty="Nothing needs attention."
          rows={exceptions.map((row) => ({ key: row.key, cells: [row.kind, link(`/warehouse/usage${qs({ q: row.joNumber })}`, row.joNumber), row.detail] }))} />
      )}
    </div>
  );
}
