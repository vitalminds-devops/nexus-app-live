"use client";

import { JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { Clock, MapPin, Phone } from "lucide-react";
import { useState } from "react";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { userKeyOf } from "@/lib/offline/db";
import { offlineRead } from "@/lib/offline/reads";
import { useOfflineWorker } from "@/lib/offline/worker";
import { fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { DispatchRow } from "@/lib/types";

/**
 * Technician portal (I-F16, phone first): today's dispatches where the caller is leader or member, in board order.
 * Open ones first; the ones dispatch has closed (statusAtEnd) follow under Done.
 */
export default function TodayPage() {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [open, setOpen] = useState<string | null>(null);
  // Without signal the page opens from what this phone saved (0013 § 20): the list, each job order opened, its SAR.
  useOfflineWorker("/today");
  const userKey = me.role === "TECHNICIAN" ? userKeyOf(me.id, me.tenantId) : null;
  const today = useQuery({
    queryKey: ["technician", "today"],
    queryFn: () => offlineRead(userKey, "today", () => api<DispatchRow[]>("GET", "/technician/today")),
    // Run even when the browser says it's offline: the read falls back to what the phone saved.
    networkMode: "offlineFirst",
  });
  const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date());
  const time = (v: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(v));

  const rows = today.data ?? [];
  const active = rows.filter((r) => !r.statusAtEnd);
  const done = rows.filter((r) => r.statusAtEnd);

  const card = (r: DispatchRow, i?: number) => {
    const jo = r.jobOrder;
    const address = [jo.serviceStreet, jo.serviceBarangay, jo.serviceCity].filter(Boolean).join(", ");
    const status = r.statusAtEnd ?? jo.status;
    return (
      <li key={r.id}>
        <Card className="gap-3 p-4">
          <button type="button" onClick={() => setOpen(jo.id)} className="-m-1 rounded-md p-1 text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">
                  {i !== undefined && <span className="font-semibold text-foreground">{i + 1}. </span>}
                  {jo.joNumber} · {JOB_ORDER_TYPE_LABEL[jo.type]}
                </div>
                <div className="mt-0.5 text-base font-semibold">{fullName(jo.customer)}</div>
              </div>
              <StatusBadge tone={JOB_ORDER_STATUS_TONE[status]}>{JOB_ORDER_STATUS_LABEL[status]}</StatusBadge>
            </div>
            <div className="mt-2 space-y-1 text-sm text-muted-foreground">
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /> {address || "No address on file"}
              </p>
              {jo.installationSchedule && (
                <p className="flex items-center gap-2">
                  <Clock className="size-4 shrink-0" aria-hidden /> Scheduled {time(jo.installationSchedule)}
                </p>
              )}
            </div>
          </button>
          {jo.customer.mobileNumber && !r.statusAtEnd && (
            // Large tap target: this is used in the field, one-handed.
            <Button asChild variant="outline" className="h-11 w-full">
              <a href={`tel:${jo.customer.mobileNumber}`} aria-label={`Call ${fullName(jo.customer)}`}>
                <Phone /> {jo.customer.mobileNumber}
              </a>
            </Button>
          )}
        </Card>
      </li>
    );
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Today" description={day} />
      {today.isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {today.error.message}
          <Button variant="outline" size="sm" onClick={() => void today.refetch()}>
            Retry
          </Button>
        </p>
      ) : !today.data ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : !rows.length ? (
        <Card className="p-8 text-center text-muted-foreground">No job orders dispatched to you today.</Card>
      ) : (
        <div className="space-y-8">
          {active.length > 0 ? (
            <ol className="space-y-3" aria-label="To do">
              {active.map((r, i) => card(r, i))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">All of today&apos;s job orders are done.</p>
          )}
          {done.length > 0 && (
            <section>
              <h2 className="mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Done</h2>
              <ul className="space-y-3" aria-label="Done">
                {done.map((r) => card(r))}
              </ul>
            </section>
          )}
        </div>
      )}
      <JobOrderSheet id={open} onClose={() => setOpen(null)} />
    </div>
  );
}
