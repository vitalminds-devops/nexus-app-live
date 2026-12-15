"use client";

import { useT } from "./verifi-context";

/** A tab whose screens arrive in a later milestone (M13–M15); the shell around it is live. */
export function ComingSoon({ title }: { title: string }) {
  const t = useT();
  return (
    <section className="flex flex-col gap-1 p-4">
      <h1 className="text-xl font-semibold">{t(title)}</h1>
      <p className="text-sm text-muted-foreground">{t("shell.comingSoon")}</p>
    </section>
  );
}
