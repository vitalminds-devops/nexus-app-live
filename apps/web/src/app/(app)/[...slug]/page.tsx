"use client";

import { Construction } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { canRead, landing, navItem } from "@/lib/nav";
import { useMe } from "@/lib/session";

// shortcut: one placeholder for every module screen until its UI step builds it (WEB-UI § 4); delete as screens land.
export default function PlannedScreen() {
  const me = useMe();
  const item = navItem(usePathname());
  const allowed = item && canRead(me, item);

  return (
    <>
      <PageHeader title={allowed ? item.label : "Page not found"} />
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
          <Construction className="size-8 text-muted-foreground" aria-hidden />
          <p className="max-w-md text-muted-foreground">
            {allowed
              ? `This screen is built in ${item.step} of the web UI plan.`
              : "This page does not exist, or your role cannot open it."}
          </p>
          {!allowed && (
            <Link href={landing(me)} className="text-sm underline underline-offset-4">
              Go to your start page
            </Link>
          )}
        </CardContent>
      </Card>
    </>
  );
}
