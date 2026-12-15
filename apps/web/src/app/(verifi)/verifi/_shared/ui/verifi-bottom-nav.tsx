"use client";

import { ClipboardCheck, House, ListChecks, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "./verifi-context";

// Guide 9.1. The optional Team map waits for the owner's decision (M15); Admin arrives with its screens in M15.
const ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/verifi", label: "common.home", icon: House },
  { href: "/verifi/jobs", label: "common.jobs", icon: ListChecks },
  { href: "/verifi/validation", label: "misc.validation", icon: ClipboardCheck },
  { href: "/verifi/profile", label: "common.profile", icon: UserRound },
];

export function VerifiBottomNav() {
  const t = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t("app.mainNavigation")} className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md border-t bg-background pb-[env(safe-area-inset-bottom)]">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = href === "/verifi" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${active ? "font-semibold text-primary" : "text-muted-foreground"}`}
          >
            <Icon className="size-5" aria-hidden />
            {t(label)}
          </Link>
        );
      })}
    </nav>
  );
}
