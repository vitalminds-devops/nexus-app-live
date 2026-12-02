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
import { Plus, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { pillSelectClass } from "@/components/customer-form";
import { JobOrderTable, type JobOrderFilters } from "@/components/job-order-queue";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { NewJobOrderDialog, useCanCreateJobOrder } from "@/components/new-job-order";
import { PageHeader } from "@/components/page-header";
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
  const pill = pillSelectClass;
  const canCreate = useCanCreateJobOrder();
  const [creating, setCreating] = useState(false);
  // The job order just created, opened in its sheet.
  const [created, setCreated] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        title="Job orders"
        description="Every installation, repair and field visit, from close deal to activation."
        actions={
          canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> New job order
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select aria-label="Status" value={filters.status ?? ""} onChange={(e) => set({ ...filters, status: (e.target.value || undefined) as JobOrderStatus })} className={pill}>
          <option value="">All statuses</option>
          {JOB_ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {JOB_ORDER_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select aria-label="Type" value={filters.type ?? ""} onChange={(e) => set({ ...filters, type: (e.target.value || undefined) as JobOrderType })} className={pill}>
          <option value="">All types</option>
          {JOB_ORDER_TYPES.map((t) => (
            <option key={t} value={t}>
              {JOB_ORDER_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <select
          aria-label="Hold"
          value={filters.holdReason ?? ""}
          onChange={(e) => set({ ...filters, holdReason: (e.target.value || undefined) as HoldReason })}
          className={pill}
        >
          <option value="">Any hold</option>
          {HOLD_REASONS.map((r) => (
            <option key={r} value={r}>
              {HOLD_REASON_LABEL[r]}
            </option>
          ))}
        </select>
        {filtered && (
          <Button variant="ghost" onClick={() => set({})}>
            <X /> Clear filters
          </Button>
        )}
      </div>
      {/* Keyed on the filters so paging starts again from the first page when they change. */}
      <JobOrderTable key={JSON.stringify(filters)} filters={filters} empty={filtered ? "No job orders match these filters." : "No job orders yet."} />
      <NewJobOrderDialog open={creating} onOpenChange={setCreating} onCreated={setCreated} />
      <JobOrderSheet id={created} onClose={() => setCreated(null)} />
    </>
  );
}
