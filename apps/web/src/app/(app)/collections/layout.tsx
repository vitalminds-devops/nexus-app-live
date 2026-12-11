"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/business-center/common";
import { CollectionsScope } from "@/components/collections/scope";
import { PageHeader } from "@/components/page-header";
import { LoadError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Tenant } from "@/lib/types";

const tabs = [
  { href: "/collections", label: "Payments" },
  { href: "/collections/ibas", label: "IBAS imports" },
  { href: "/collections/reconciliation", label: "Daily reconciliation" },
];

export default function CollectionsLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const { tenantId } = useSession();
  const pathname = usePathname();
  const platform = me.role === "SUPER_ADMIN";
  const tenants = useQuery({
    queryKey: ["tenants"],
    queryFn: () => api<Tenant[]>("GET", "/tenants"),
    enabled: platform && !!tenantId,
  });
  const tenant = platform ? tenants.data?.find((item) => item.id === tenantId) : me.tenant;
  if (!can(me, "COLLECTIONS", "R")) return <AccessDenied />;

  return (
    <>
      <nav aria-label="Collections" className="-mx-4 mb-6 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-6">
          {tabs.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} aria-current={pathname === href ? "page" : undefined}
                className="inline-flex h-10 items-center border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {!tenantId ? <PageHeader title="Collections" description="Choose a tenant from the sidebar." /> :
        platform && tenants.isError ? <LoadError error={tenants.error} onRetry={() => void tenants.refetch()} /> :
        tenant ? (
          <CollectionsScope.Provider key={tenantId} value={{ tenantId: platform ? tenantId : undefined, timezone: tenant.timezone }}>
            {children}
          </CollectionsScope.Provider>
        ) : <p className="text-sm text-muted-foreground">Loading tenant…</p>}
    </>
  );
}
