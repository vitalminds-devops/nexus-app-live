"use client";

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "../../../_shared/ui/verifi-context";
import { overview } from "../api";

const PROGRESS = [
  ["notStarted", "adminOverview.notStarted", "adminOverview.notStartedHint"],
  ["takingPhotos", "adminOverview.takingPhotos", "adminOverview.takingPhotosHint"],
  ["sarSigned", "adminOverview.sarSigned", "adminOverview.sarSignedHint"],
  ["withRetakes", "adminOverview.withRetakes", "adminOverview.withRetakesHint"],
  ["completed", "adminOverview.completed", "adminOverview.completedHint"],
] as const;

/** Admin → Overview: where jobs stand, the last 14 days of photos, and the AI's state and use this month. */
export function OverviewPanel() {
  const t = useT();
  const data = useQuery({ queryKey: ["verifi", "admin", "overview"], queryFn: overview, refetchOnWindowFocus: true });
  if (data.isError) return <p role="alert" className="text-sm text-destructive">{data.error.message}</p>;
  if (!data.data) return <Skeleton className="h-64" />;
  const { jobProgress, photosByDay, allTime, ai } = data.data;
  const busiest = Math.max(1, ...photosByDay.map((d) => d.passed + d.retake + d.pending));
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border p-4" aria-label={t("adminOverview.jobProgress")}>
        <h2 className="mb-3 font-semibold">{t("adminOverview.jobProgress")}</h2>
        <dl className="grid grid-cols-2 gap-3">
          {PROGRESS.map(([key, label, hint]) => (
            <div key={key} className="rounded-lg bg-muted p-3">
              <dt className="text-xs text-muted-foreground">{t(label)}</dt>
              <dd className="text-2xl font-semibold">{jobProgress[key]}</dd>
              <dd className="text-xs text-muted-foreground">{t(hint)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border p-4" aria-label={t("adminOverview.photosTitle")}>
        <h2 className="font-semibold">{t("adminOverview.photosTitle")}</h2>
        <p className="mb-3 text-xs text-muted-foreground">{t("adminOverview.allTime", allTime)}</p>
        <ul className="flex flex-col gap-1.5">
          {photosByDay.map((d) => (
            <li key={d.day} className="flex items-center gap-2 text-xs">
              <span className="w-20 shrink-0 text-muted-foreground">{d.day.slice(5)}</span>
              <span className="flex h-3 flex-1 overflow-hidden rounded-full bg-muted" aria-label={t("adminOverview.dayCaption", d)}>
                <span className="bg-success" style={{ width: `${(d.passed / busiest) * 100}%` }} />
                <span className="bg-destructive" style={{ width: `${(d.retake / busiest) * 100}%` }} />
                <span className="bg-warning" style={{ width: `${(d.pending / busiest) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border p-4" aria-label={t("admin.aiVerification")}>
        <h2 className="font-semibold">{t("admin.aiVerification")}</h2>
        {ai.enabled ? (
          <dl className="mt-2 grid gap-1 text-sm">
            <div className="flex justify-between gap-2"><dt>{t("admin.model")}</dt><dd>{ai.model}</dd></div>
            <div className="flex justify-between gap-2">
              <dt>{t("adminOverview.aiPassRate")}</dt>
              <dd>{ai.checksThisMonth ? `${Math.round((ai.passedThisMonth / ai.checksThisMonth) * 100)}%` : "—"} · {t("adminOverview.photosChecked", { n: ai.checksThisMonth })}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>{t("adminOverview.aiTokens")}</dt>
              <dd>
                {ai.monthlyTokenBudget
                  ? t("adminOverview.tokensLeft", { left: Math.max(0, ai.monthlyTokenBudget - ai.tokensThisMonth).toLocaleString(), budget: ai.monthlyTokenBudget.toLocaleString() })
                  : t("adminOverview.callsNoBudget", { n: ai.callsThisMonth })}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">{t("adminOverview.aiOff")}</p>
        )}
      </section>
    </div>
  );
}
