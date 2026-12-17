"use client";

import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { DispatchList } from "./dispatch-list";
import { TodayStats } from "./today-stats";

/** Home: today's dispatches to the technician's team. */
export function HomeView() {
  const t = useT();
  const { name } = useVerifiUser();
  return (
    <section className="flex flex-col gap-4 p-4">
      <div>
        <h1 className="text-xl font-semibold">{t("shell.welcome", { name })}</h1>
        <p className="text-sm text-muted-foreground">{t("home.dispatchedTeam")}</p>
      </div>
      <TodayStats />
      <DispatchList />
    </section>
  );
}
