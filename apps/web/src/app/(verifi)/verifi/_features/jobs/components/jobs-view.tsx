"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useT } from "../../../_shared/ui/verifi-context";
import { DispatchList } from "./dispatch-list";

/** Jobs: the dispatch list for any day (today when no date is picked). */
export function JobsView() {
  const t = useT();
  const [date, setDate] = useState("");
  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{t("common.jobs")}</h1>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t("jobs.pickDate", { date: date || t("screens.today") })}
        <Input type="date" className="h-11" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <DispatchList date={date || undefined} />
    </section>
  );
}
