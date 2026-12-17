"use client";

import { JOB_ORDER_STATUS_LABEL, type JobOrderStatus } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Clock } from "lucide-react";
import { keptRead } from "../../../_shared/offline/kept";
import { profileKey } from "../../../_shared/offline/profile";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { dispatchStatus } from "../api";

const label = (status: string) => JOB_ORDER_STATUS_LABEL[status as JobOrderStatus] ?? status;

/**
 * Read-only (decision 0013 § 15): Dispatch sets the outcome in Nexus. The technician sees where the job order stands
 * and which outcome Dispatch records when the work is done.
 */
export function DispatchStatusPanel({ jobOrderId }: { jobOrderId: string }) {
  const t = useT();
  const user = useVerifiUser();
  const status = useQuery({
    queryKey: ["verifi", "dispatch-status", jobOrderId],
    queryFn: () => keptRead(profileKey(user.userId, user.tenantId), `status:${jobOrderId}`, () => dispatchStatus(jobOrderId)),
    networkMode: "offlineFirst",
    refetchOnWindowFocus: true,
  });
  if (!status.data) return null;
  const { completed, expectedOutcome } = status.data;
  return (
    <section aria-label={t("screens.dispatchStatus")} className="flex items-start gap-3 rounded-xl border p-4">
      {completed ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden /> : <Clock className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />}
      <div className="min-w-0 text-sm">
        <p className="font-medium">{t("screens.jobOrderStatus", { status: label(status.data.status) })}</p>
        <p className="text-muted-foreground">
          {completed ? t("screens.outcomeRecorded") : t("screens.outcomeExpected", { status: label(expectedOutcome) })}
        </p>
      </div>
    </section>
  );
}
