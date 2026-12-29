"use client";

import { Building2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/app-recovery";
import { Card, CardContent } from "@/components/ui/card";
import { RefsError } from "@/components/warehouse/list-parts";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import { useRefs } from "@/lib/warehouse";

/** Warehouse sections (UI-4): one route each, behind a tab bar above the page's own header. */
export default function WarehouseLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const { tenantId } = useSession();
  const pathname = usePathname();
  // Only for roles that get past the access check below.
  const refs = useRefs(can(me, "WAREHOUSE", "R"));
  // A tab the role can't read is hidden, and its URL gets the same answer as the whole module.
  const allTabs = [
    { href: "/warehouse/setup", label: "Setup", allowed: true },
    { href: "/warehouse/overview", label: "Overview", allowed: can(me, "WAREHOUSE", "R") && can(me, "REPORTS", "R") },
    { href: "/warehouse", label: "Stock", allowed: true },
    { href: "/warehouse/serials", label: "Serials & reels", allowed: true },
    { href: "/warehouse/deliveries", label: "Deliveries", allowed: true },
    { href: "/warehouse/transfers", label: "Transfers", allowed: true },
    { href: "/warehouse/movements", label: "Movements", allowed: true },
    { href: "/warehouse/usage", label: "Usage", allowed: can(me, "USAGE", "R") },
    { href: "/warehouse/recoveries", label: "Recoveries", allowed: can(me, "TERMINATED_SUBSCRIBERS", "R") },
    { href: "/warehouse/tool-declarations", label: "Tool declarations", allowed: can(me, "TECHNICIAN_PORTAL", "R") },
  ];
  const tabs = allTabs.filter((t) => t.allowed);
  const active = (href: string) => (href === "/warehouse" ? pathname === href || pathname.startsWith("/warehouse/stock/") : href === "/warehouse/serials" ? pathname.startsWith("/warehouse/serials") || pathname.startsWith("/warehouse/reels/") : pathname === href || pathname.startsWith(`${href}/`));
  if (!can(me, "WAREHOUSE", "R") || allTabs.some((t) => !t.allowed && active(t.href))) return <AccessDenied />;

  return (
    <>
      {/* Phones: the bar scrolls sideways inside the page gutter instead of wrapping; the underline stays inside the box so nothing scrolls vertically. */}
      <nav aria-label="Warehouse" className="-mx-4 mb-6 overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <ul className="flex gap-6">
          {tabs.map((t) => (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active(t.href) ? "page" : undefined}
                className="relative inline-flex h-10 items-center rounded-sm text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 focus-visible:outline-none aria-[current=page]:text-foreground aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-0 aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-foreground"
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {me.role === "SUPER_ADMIN" && !tenantId ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Building2 className="size-8 text-muted-foreground" aria-hidden />
            <p className="max-w-md text-muted-foreground">Pick a tenant in the sidebar to see its warehouse.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <RefsError refs={refs} focusAfter={() => document.querySelector<HTMLElement>('nav[aria-label="Warehouse"] [aria-current="page"]')} className="mb-6" />
          {children}
        </>
      )}
    </>
  );
}
