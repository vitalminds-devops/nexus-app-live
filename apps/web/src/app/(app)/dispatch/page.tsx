"use client";

import { CalendarDays, ListTodo, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AccessDenied } from "@/components/app-recovery";
import { CrewsPanel } from "@/components/crews-panel";
import { DispatchBoard } from "@/components/dispatch-board";
import { useJobOrderCounts } from "@/components/job-order-queue";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

const TABS = ["board", "crews"] as const;
type Tab = (typeof TABS)[number];

// Same underline tabs as the pipeline page.
const tabClass =
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:border-transparent data-active:text-foreground focus-visible:border-transparent focus-visible:ring-inset focus-visible:outline-none group-data-horizontal/tabs:after:bottom-[-1px]";

/** Dispatch (UI-3): the day's board and the crews that go out. */
export default function DispatchPage() {
  const me = useMe();
  if (!can(me, "DISPATCH", "R")) return <AccessDenied />;

  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <Dispatch />
    </Suspense>
  );
}

function Dispatch() {
  const router = useRouter();
  const params = useSearchParams();
  const counts = useJobOrderCounts();
  const param = params.get("tab");
  const crewId = params.get("crew");
  const tab: Tab = TABS.includes(param as Tab) ? (param as Tab) : "board";
  const waiting = counts.data?.FOR_DISPATCH;

  return (
    <>
      <PageHeader
        title="Dispatch"
        description="Plan each day's dispatches by municipality and keep the crews up to date."
        actions={
          <Button variant="outline" className="rounded-full" asChild>
            <Link href="/job-orders?status=FOR_DISPATCH">
              <ListTodo /> For dispatch
              {waiting !== undefined && <Badge className="tabular-nums">{waiting}</Badge>}
            </Link>
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={(v) => router.replace(`?tab=${v}`, { scroll: false })} className="gap-6">
        <div className="overflow-x-auto overflow-y-hidden border-b">
          <TabsList variant="line" aria-label="Dispatch views" className="group-data-horizontal/tabs:h-11 gap-0 p-0">
            <TabsTrigger value="board" className={tabClass}>
              <CalendarDays aria-hidden /> Board
            </TabsTrigger>
            <TabsTrigger value="crews" className={tabClass}>
              <UsersRound aria-hidden /> Crews
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="board">
          <DispatchBoard crewId={crewId} onCrewChange={(id) => router.replace(id ? `?tab=board&crew=${id}` : "?tab=board", { scroll: false })} />
        </TabsContent>
        <TabsContent value="crews">
          <CrewsPanel />
        </TabsContent>
      </Tabs>
    </>
  );
}
