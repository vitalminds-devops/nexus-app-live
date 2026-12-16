"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarClock } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { JobOrderSar } from "@/components/job-order-sar";
import { Skeleton } from "@/components/ui/skeleton";
import { jobKey, useJob } from "../../evidence";
import { useT } from "../../../_shared/ui/verifi-context";

/**
 * The job's SAR (decision 0013 § 4): Nexus's own SAR, with its drafts and queued saves (M12A). The technician is told
 * the dispatch-day rule (Q0013-2, kept) before starting to fill it.
 */
export function SarView({ id }: { id: string }) {
  const t = useT();
  const job = useJob(id);
  const cache = useQueryClient();
  // Back on the job page, its SAR state is read again.
  useEffect(() => () => void cache.invalidateQueries({ queryKey: jobKey(id) }), [cache, id]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Link href={`/verifi/jobs/${id}`} className="flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {t("jobPage.back")}
      </Link>
      <p role="note" className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm">
        <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
        Submit the signed SAR on the dispatch day. After that day it can no longer be sent from your account: contact Dispatch.
      </p>
      {job.data ? (
        <JobOrderSar jobOrderId={job.data.jobOrderId} />
      ) : job.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("jobPage.openFailed")} {job.error.message}
        </p>
      ) : (
        <Skeleton className="h-64" />
      )}
    </div>
  );
}
