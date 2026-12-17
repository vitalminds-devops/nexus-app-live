"use client";

import { requirements } from "@nexus/verifi-shared";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "../../../_shared/ui/verifi-context";
import { reports, type Reports } from "../api";

const percent = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);
const title = (code: string) => requirements.find((r) => r.code === code)?.title ?? code;
// CSV fields are quoted, with quotes doubled (RFC 4180), so names with commas survive.
const csvCell = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;

export function reportCsv(data: Reports) {
  const head = ["Technician", "Jobs submitted", "Photos", "First-try pass", "Retakes", "Sent back by admin"];
  const rows = data.technicians.map((r) => [r.technician, r.jobsSubmitted, r.photos, percent(r.firstTryPass), r.retakes, r.sentBack]);
  return [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

/** Admin → Reports: work per technician over 7 or 30 days, the steps retaken most, and a CSV of the table. */
export function ReportsPanel() {
  const t = useT();
  const [days, setDays] = useState<7 | 30>(7);
  const data = useQuery({ queryKey: ["verifi", "admin", "reports", days], queryFn: () => reports(days) });

  function download() {
    if (!data.data) return;
    const url = URL.createObjectURL(new Blob([reportCsv(data.data)], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `verifi-report-${days}-days.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("reports.description")}</p>
      <div className="flex gap-2">
        <NativeSelect aria-label={t("screens.period")} className="w-full! flex-1 [&>select]:min-h-11" value={days} onChange={(e) => setDays(Number(e.target.value) as 7 | 30)}>
          <NativeSelectOption value={7}>{t("reports.lastDays", { n: 7 })}</NativeSelectOption>
          <NativeSelectOption value={30}>{t("reports.lastDays", { n: 30 })}</NativeSelectOption>
        </NativeSelect>
        <Button variant="outline" className="h-11" disabled={!data.data?.technicians.length} onClick={download}>
          <Download /> CSV
        </Button>
      </div>
      {data.isError ? (
        <p role="alert" className="text-sm text-destructive">{data.error.message}</p>
      ) : !data.data ? (
        <Skeleton className="h-40" />
      ) : !data.data.technicians.length ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{t("reports.empty")}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-3" aria-label={t("reports.title")}>
            {data.data.technicians.map((r) => (
              <li key={r.technicianId} className="rounded-xl border p-3 text-sm" aria-label={r.technician}>
                <p className="font-semibold">{r.technician}</p>
                <p className="text-muted-foreground">
                  {t("reports.jobsN", { n: r.jobsSubmitted })} · {t("reports.photosN", { n: r.photos })} · {t("reports.firstTryN", { rate: percent(r.firstTryPass) })}
                </p>
                <p className="text-muted-foreground">
                  {t("reports.retakesN", { n: r.retakes })} · {t("reports.sentBackN", { n: r.sentBack })}
                </p>
              </li>
            ))}
          </ul>
          {data.data.mostRetaken.length > 0 && (
            <section className="rounded-xl border p-3 text-sm">
              <h2 className="mb-1 font-semibold">{t("reports.mostRetaken")}</h2>
              <ol className="list-decimal pl-5">
                {data.data.mostRetaken.map((s) => (
                  <li key={s.category}>
                    {title(s.category)} · {t("reports.retakesN", { n: s.retakes })}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </div>
  );
}
