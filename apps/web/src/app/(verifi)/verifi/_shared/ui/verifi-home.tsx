"use client";

import { useT, useVerifiUser } from "./verifi-context";

/** Home until M13 brings today's jobs to it. */
export function VerifiHome() {
  const t = useT();
  const { name } = useVerifiUser();
  return (
    <section className="flex flex-col gap-1 p-4">
      <h1 className="text-xl font-semibold">{t("shell.welcome", { name })}</h1>
      <p className="text-sm text-muted-foreground">{t("app.selectJob")}</p>
    </section>
  );
}
