"use client";

import {
  HOLD_REASON_LABEL,
  HOLD_REASONS,
  JOB_ORDER_STATUS_LABEL,
  JOB_ORDER_STATUSES,
  JOB_ORDER_TYPE_LABEL,
  JOB_ORDER_TYPES,
  type HoldReason,
  type JobOrderStatus,
  type JobOrderType,
} from "@nexus/shared";
import { CalendarClock, ClipboardCheck, Plus, ShieldCheck, Truck, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense, useState } from "react";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { JobOrderTable, useJobOrderCounts, type JobOrderFilters } from "@/components/job-order-queue";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { useCanCreateJobOrder } from "@/components/new-job-order";
import { PageHeader } from "@/components/page-header";
import { FacetFilter } from "@/components/facet-filter";
import { ListToolbar } from "@/components/list-toolbar";
import { Button } from "@/components/ui/button";
import { qs } from "@/lib/format";

/** Every job order the user may read (UI-3), filtered on the server by status, type and hold. */
export default function JobOrdersPage() {
  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <JobOrders />
    </Suspense>
  );
}

const pick = <T extends string>(value: string | null, allowed: readonly T[]) => (allowed.includes(value as T) ? (value as T) : undefined);

function JobOrders() {
  const router = useRouter();
  const params = useSearchParams();
  // Filters live in the URL so a view such as "For dispatch" can be bookmarked or shared.
  const filters: JobOrderFilters = {
    status: pick<JobOrderStatus>(params.get("status"), JOB_ORDER_STATUSES),
    type: pick<JobOrderType>(params.get("type"), JOB_ORDER_TYPES),
    holdReason: pick<HoldReason>(params.get("holdReason"), HOLD_REASONS),
  };
  const set = (next: JobOrderFilters) => router.replace(`/job-orders${qs({ ...next })}`, { scroll: false });
  const filtered = Object.values(filters).some(Boolean);
  const canCreate = useCanCreateJobOrder();
  // The job order just created (the new-job-order page sends `open`), opened in its sheet.
  // The id is read from the URL, and a dismissed one is remembered so the sheet stays closed.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const opened = params.get("open");
  const created = opened && opened !== dismissed ? opened : null;
  const counts = useJobOrderCounts();
  const n = (...s: JobOrderStatus[]) => s.reduce((t, k) => t + (counts.data?.[k] ?? 0), 0);
  const kpis: KpiItem[] = counts.data
    ? [
        { label: "To verify", icon: ClipboardCheck, note: "For verification or validation", value: n("FOR_VERIFICATION", "FOR_VALIDATION") },
        { label: "For dispatch", icon: CalendarClock, note: "Confirmed, waiting for a crew", value: n("FOR_DISPATCH") },
        { label: "In the field", icon: Truck, note: "Dispatched to a crew", value: n("DISPATCHED") },
        { label: "Activated", icon: ShieldCheck, note: "Installed and live", value: n("ACTIVATED") },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="Job orders"
        description="Every installation, repair and field visit, from close deal to activation."
        actions={
          canCreate && (
            <Button asChild>
              <Link href="/job-orders/new">
                <Plus /> New job order
              </Link>
            </Button>
          )
        }
      />
      {!counts.isError && <KpiStrip items={kpis} loading={!counts.data} />}
      <ListToolbar facets={<>
        <FacetFilter label="Status" value={filters.status} onChange={(status) => set({ ...filters, status })} options={JOB_ORDER_STATUSES.map((v) => ({ value: v, label: JOB_ORDER_STATUS_LABEL[v] }))} />
        <FacetFilter label="Type" value={filters.type} onChange={(type) => set({ ...filters, type })} options={JOB_ORDER_TYPES.map((v) => ({ value: v, label: JOB_ORDER_TYPE_LABEL[v] }))} />
        <FacetFilter label="Hold" value={filters.holdReason} onChange={(holdReason) => set({ ...filters, holdReason })} options={HOLD_REASONS.map((v) => ({ value: v, label: HOLD_REASON_LABEL[v] }))} />
        {filtered && (
          <Button variant="ghost" onClick={() => set({})}>
            <X /> Clear filters
          </Button>
        )}
      </>} />
      {/* Keyed on the filters so paging starts again from the first page when they change. */}
      <JobOrderTable key={JSON.stringify(filters)} filters={filters} empty={filtered ? "No job orders match these filters." : "No job orders yet."} />
      <JobOrderSheet id={created} onClose={() => (setDismissed(opened), router.replace(`/job-orders${qs({ ...filters })}`, { scroll: false }))} />
    </>
  );
}
