"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/business-center/common";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

const tabs = [
  { href: "/business-center", label: "Communication logs" },
  { href: "/business-center/outbound", label: "ADS/PDS call-outs" },
  { href: "/business-center/surveys", label: "Surveys" },
  { href: "/business-center/cx", label: "CX logs" },
  { href: "/business-center/inquiries", label: "Inquiries" },
];

export default function BusinessCenterLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  if (!can(me, "BUSINESS_CENTER", "R")) return <AccessDenied />;

  return (
    <>
      <nav aria-label="Business center" className="-mx-4 mb-6 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-6">
          {(can(me, "TERMINATED_SUBSCRIBERS", "R")
            ? [...tabs, { href: "/business-center/recoveries", label: "Recoveries" }]
            : tabs).map(({ href, label }) => (
            <li key={href}>
              <Link href={href} aria-current={pathname === href ? "page" : undefined}
                className="inline-flex h-10 items-center border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </>
  );
}
