"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useT, useVerifiUser } from "../../../_shared/ui/verifi-context";
import { OverviewPanel } from "./overview-panel";
import { ReportsPanel } from "./reports-panel";
import { ReviewPanel } from "./review-panel";

const SECTIONS = [
  { key: "", label: "admin.overview" },
  { key: "review", label: "admin.review" },
  { key: "reports", label: "admin.reports" },
] as const;

/**
 * Admin (guide 9.2): Overview, Review, Reports. The gate only hides the screens; the API refuses non-admins anyway.
 * Users, settings and the audit log stay Nexus's own screens.
 */
export function AdminView({ section }: { section: string }) {
  const t = useT();
  const user = useVerifiUser();
  const router = useRouter();
  useEffect(() => {
    if (user.role !== "ADMIN") router.replace("/verifi");
  }, [user.role, router]);
  if (user.role !== "ADMIN") return null;

  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{t("admin.title")}</h1>
      <nav aria-label={t("admin.title")} className="flex gap-2">
        {SECTIONS.map((s) => (
          <Link
            key={s.key}
            href={`/verifi/admin${s.key && `/${s.key}`}`}
            aria-current={section === s.key ? "page" : undefined}
            className={`flex min-h-11 flex-1 items-center justify-center rounded-lg border text-sm ${section === s.key ? "bg-primary text-primary-foreground" : ""}`}
          >
            {t(s.label)}
          </Link>
        ))}
      </nav>
      {section === "review" ? <ReviewPanel /> : section === "reports" ? <ReportsPanel /> : <OverviewPanel />}
    </section>
  );
}
