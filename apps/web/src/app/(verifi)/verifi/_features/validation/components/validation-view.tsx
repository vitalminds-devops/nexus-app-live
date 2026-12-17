"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { statusKey } from "../../jobs";
import { listQueryOptions } from "../../../_shared/live/polling";
import { keptRead } from "../../../_shared/offline/kept";
import { profileKey } from "../../../_shared/offline/profile";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { startedJobs, type ListFilter } from "../api";

const TABS = [
  { status: "", label: "jobs.all", count: "all" },
  { status: "IN_PROGRESS", label: "status.inProgress", count: "inProgress" },
  { status: "APPROVED", label: "status.approved", count: "approved" },
] as const;

/** Validation (started jobs) and History (approved ones): search, filters and pages; kept on the phone per filter. */
export function ValidationView({ history = false }: { history?: boolean }) {
  const t = useT();
  const user = useVerifiUser();
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const [status, setStatus] = useState<ListFilter["status"] | "">(history ? "APPROVED" : "");
  const [serviceType, setServiceType] = useState<ListFilter["serviceType"] | "">("");
  const [page, setPage] = useState(1);
  const filter: ListFilter = { page, q: search || undefined, status: status || undefined, serviceType: serviceType || undefined };
  const list = useQuery({
    queryKey: ["verifi", "started", filter] as const,
    queryFn: () => keptRead(profileKey(user.userId, user.tenantId), `started:${JSON.stringify(filter)}`, () => startedJobs(filter)),
    // Counts apply across status tabs and pages for the same search and service type.
    placeholderData: (previous, previousQuery) => {
      const previousFilter = previousQuery?.queryKey[2];
      if (previousFilter?.q === filter.q && previousFilter?.serviceType === filter.serviceType) return previous;
    },
    networkMode: "offlineFirst",
    ...listQueryOptions,
  });
  const pageData = list.isPlaceholderData ? undefined : list.data;
  const reset = (apply: () => void) => {
    apply();
    setPage(1);
  };

  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{history ? t("screens.history") : t("misc.validation")}</h1>
      <Input type="search" className="h-11" aria-label={t("jobs.searchTech")} placeholder={t("jobs.searchTech")} value={q} onChange={(e) => reset(() => setQ(e.target.value))} />
      {!history && (
        <div role="tablist" aria-label={t("screens.statusFilter")} className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          {TABS.map((tab) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={status === tab.status}
              className={`flex min-h-11 flex-col items-center justify-center rounded-md text-xs ${status === tab.status ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"}`}
              onClick={() => reset(() => setStatus(tab.status))}
            >
              {t(tab.label)}
              <span className="text-sm tabular-nums" aria-label={t("screens.tabCount", { tab: t(tab.label) })}>
                {list.data?.counts?.[tab.count] ?? "–"}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 gap-2">
        <NativeSelect aria-label={t("screens.serviceTypeFilter")} className="w-full! [&>select]:min-h-11" value={serviceType} onChange={(e) => reset(() => setServiceType(e.target.value as ListFilter["serviceType"] | ""))}>
          <NativeSelectOption value="">{t("jobs.all")}</NativeSelectOption>
          <NativeSelectOption value="ACTIVATION">{t("screens.activation")}</NativeSelectOption>
          <NativeSelectOption value="REPAIR">{t("screens.repair")}</NativeSelectOption>
        </NativeSelect>
      </div>
      {list.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("jobs.loadFailed")}
        </p>
      ) : !pageData ? (
        <Skeleton className="h-28" />
      ) : !pageData.rows.length ? (
        <div className="rounded-xl border p-6 text-center">
          <p className="font-medium">{t("jobs.noMatch")}</p>
          <p className="text-sm text-muted-foreground">{t("jobs.tryDifferent")}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={history ? t("screens.history") : t("misc.validation")}>
          {pageData.rows.map((job) => (
            <li key={job.id}>
              <Link href={`/verifi/jobs/${job.id}`} className="flex flex-col gap-1 rounded-xl border bg-card p-4">
                <span className="flex items-start justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {job.jobOrder.joNumber} · {job.installationType}
                  </span>
                  <Badge>{t(statusKey(job.status))}</Badge>
                </span>
                <span className="font-semibold">{job.jobOrder.customerName}</span>
                <span className="text-sm text-muted-foreground">{job.jobOrder.address}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pageData && pageData.total > pageData.page * pageData.pageSize && (
        <Button variant="outline" className="h-11" onClick={() => setPage((p) => p + 1)}>
          {t("jobs.more")}
        </Button>
      )}
      {page > 1 && (
        <Button variant="ghost" className="h-11" onClick={() => setPage(1)}>
          {t("jobs.showLess")}
        </Button>
      )}
    </section>
  );
}
