"use client";

import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "../../../_shared/ui/verifi-context";
import type { DispatchRow } from "../api";
import { useDispatches, useOpenJob } from "../hooks";
import { statusKey } from "../status";

/** A day's dispatches as cards (section 6.2); opening one creates its VeriFi job the first time. */
export function DispatchList({ date }: { date?: string }) {
  const t = useT();
  const list = useDispatches(date);
  const open = useOpenJob();

  if (list.isError)
    return (
      <div role="alert" className="flex flex-col gap-2 text-sm text-destructive">
        {t("jobs.loadFailed")}
        <Button variant="outline" className="h-11 self-start" onClick={() => void list.refetch()}>
          {t("common.tryAgain")}
        </Button>
      </div>
    );
  if (!list.data)
    return (
      <div aria-busy className="flex flex-col gap-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    );
  if (!list.data.rows.length)
    return (
      <div className="rounded-xl border p-6 text-center">
        <p className="font-medium">{t("jobs.noneToday")}</p>
        <p className="text-sm text-muted-foreground">{t("jobs.noAssigned")}</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {open.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("jobs.openFailed")}: {open.error.message}
        </p>
      )}
      <ol className="flex flex-col gap-3" aria-label={t("home.todayJobs")}>
        {list.data.rows.map((row) => (
          <li key={row.dispatchId}>
            <DispatchCard row={row} opening={open.isPending && open.variables?.dispatchId === row.dispatchId} onOpen={() => open.mutate(row)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function DispatchCard({ row, opening, onOpen }: { row: DispatchRow; opening: boolean; onOpen: () => void }) {
  const t = useT();
  const { jobOrder: jo, verifiJob } = row;
  return (
    <article className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            {row.sequence !== null && <span className="font-semibold text-foreground">{row.sequence}. </span>}
            {jo.joNumber}
          </p>
          <h2 className="text-base font-semibold">{jo.customerName}</h2>
        </div>
        <Badge variant={verifiJob ? "default" : "secondary"}>{t(verifiJob ? statusKey(verifiJob.status) : "statusBadge.notVerified")}</Badge>
      </div>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
        {jo.address || "—"}
      </p>
      <Button className="h-11" disabled={opening} onClick={onOpen} aria-label={`${t(verifiJob ? "jobs.evidence" : "jobs.start")}: ${jo.joNumber}`}>
        {t(verifiJob ? "jobs.evidence" : "jobs.start")}
      </Button>
    </article>
  );
}
