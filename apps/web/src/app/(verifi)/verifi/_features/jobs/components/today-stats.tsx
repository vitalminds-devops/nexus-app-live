"use client";

import { useQuery } from "@tanstack/react-query";
import { keptRead } from "../../../_shared/offline/kept";
import { profileKey } from "../../../_shared/offline/profile";
import { unsentCount } from "../../../_shared/offline/queue";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { dashboard as readDashboard } from "../api";

/** Home's "Today at a glance": one compact card, four columns. Three counts from the server, one from the phone. */
export function TodayStats() {
  const t = useT();
  const user = useVerifiUser();
  const userKey = profileKey(user.userId, user.tenantId);
  const dashboard = useQuery({
    queryKey: ["verifi", "dashboard"],
    queryFn: () => keptRead(userKey, "dashboard", readDashboard),
    networkMode: "offlineFirst",
    refetchOnWindowFocus: true,
  });
  const toUpload = useQuery({ queryKey: ["verifi", "queued", "count"], queryFn: () => unsentCount(userKey), networkMode: "always", refetchInterval: 5_000 });
  const stats = [
    { label: t("home.todayJobs"), value: dashboard.data?.jobsToday },
    { label: t("home.sarsToSign"), value: dashboard.data?.sarsToSign },
    { label: t("home.retakes"), value: dashboard.data?.retakes },
    { label: t("home.toUpload"), value: toUpload.data },
  ];
  return (
    <section aria-label={t("home.todayGlance")} className="rounded-xl border bg-card p-3">
      <dl className="grid grid-cols-4 divide-x text-center">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse gap-0.5 px-1">
            <dt className="text-[11px] leading-tight text-muted-foreground">{s.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{s.value ?? "–"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
