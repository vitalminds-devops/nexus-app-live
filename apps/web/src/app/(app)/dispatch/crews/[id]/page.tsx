"use client";

import { JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Package, TruckIcon, UsersRound } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AccessDenied, AppRecovery } from "@/components/app-recovery";
import { CrewDialog, missingForDispatch, todayText, useCrewStock, useSetCrewActive } from "@/components/crews-panel";
import { today } from "@/components/dispatch-board";
import { DetailHeader } from "@/components/detail-header";
import { FactsCard } from "@/components/facts";
import { KpiStrip } from "@/components/kpi-strip";
import { RowActions } from "@/components/row-actions";
import { StageTracker } from "@/components/stage-tracker";
import { StatusGlyph } from "@/components/status-glyph";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Crew, DispatchRow } from "@/lib/types";

/** One crew as a page (spec: Dispatch, RecordDetails). The API has no crew-by-id read, so it finds the crew in the whole list (crews are read whole). */
export default function CrewPage() {
  const me = useMe();
  if (!can(me, "DISPATCH", "R")) return <AccessDenied />;
  return (
    <Suspense>
      <CrewView />
    </Suspense>
  );
}

const TAB = "flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";

function CrewView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const router = useRouter();
  const me = useMe();
  const tz = me.tenant?.timezone;
  const day = today(tz);
  const [editing, setEditing] = useState(false);
  const setActive = useSetCrewActive();
  const { canSeeStock, stock, heldBy } = useCrewStock();
  const crews = useQuery({ queryKey: ["crews", { showInactive: true }], queryFn: () => api<Crew[]>("GET", "/crews?includeInactive=true") });
  const board = useQuery({ queryKey: ["dispatches", day], queryFn: () => api<DispatchRow[]>("GET", `/dispatches?date=${day}`), enabled: crews.isSuccess });

  if (crews.isError) return <AppRecovery title="Could not load the crew" description={crews.error.message} reload />;
  if (!crews.data) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;
  const c = crews.data.find((x) => x.id === id);
  // Only a successful read of the whole list can say a crew is not there (another tenant's or a malformed id never is).
  if (!c) return <AppRecovery title="Crew not found" description="This crew does not exist, or it is not in your scope. Check the address or go back to the crews." />;

  const mine = board.data?.filter((r) => r.crew?.id === c.id) ?? [];
  const held = heldBy(c);
  const warn = c.isActive ? missingForDispatch(c) : "";
  const canEdit = can(me, "DISPATCH", "U");

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Dispatch", href: "/dispatch" }, { label: "Crews", href: `/dispatch${list ? `?${list}` : "?tab=crews"}` }, { label: c.name }]}
        title={c.name}
        status={c.isActive ? <StatusGlyph shape="check" tone="success">Active</StatusGlyph> : <StatusGlyph shape="dash" tone="neutral">Inactive</StatusGlyph>}
        meta={[`Area: ${c.area ?? "not set"}`, c.leader ? `Leader ${fullName(c.leader)}` : "No leader assigned", ...(warn ? [warn] : [])]}
        actions={
          <>
            <Button asChild className="rounded-full"><Link href={`/dispatch?tab=board&crew=${c.id}`}>Show on board</Link></Button>
            {canEdit && <Button variant="outline" className="rounded-full" onClick={() => setEditing(true)}>Edit crew</Button>}
            {canEdit && <RowActions name={c.name} menu={[{ label: c.isActive ? "Deactivate" : "Reactivate", onSelect: () => setActive.mutate(c) }]} />}
          </>
        }
      />

      <KpiStrip
        items={[
          { icon: TruckIcon, label: "Today", value: c.dispatchesToday ?? 0, unit: (c.dispatchesToday ?? 0) === 1 ? "dispatch" : "dispatches", note: todayText(c) || "Nothing today" },
          { icon: UsersRound, label: "Members", value: c.members.length, unit: c.driver ? "+ driver" : undefined, note: "Technicians on the crew" },
          { icon: Package, label: "Stock held", value: canSeeStock && stock.data ? held.length : "—", unit: canSeeStock && stock.data ? (held.length === 1 ? "material" : "materials") : undefined, note: canSeeStock ? (stock.data ? "Different materials on hand" : "Loading") : "Not in your scope" },
          { icon: CalendarDays, label: "Still out", value: c.dispatchesOpenToday ?? 0, note: "Today's dispatches not yet closed" },
        ]}
      />

      <Card className="p-0">
        <Tabs defaultValue="overview" className="gap-0">
          <TabsList variant="line" aria-label="Crew sections" className="group-data-horizontal/tabs:h-11 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-4 py-0 [scrollbar-width:none]">
            <TabsTrigger value="overview" className={TAB}>Overview</TabsTrigger>
            <TabsTrigger value="today" className={TAB}>Today</TabsTrigger>
            {canSeeStock && <TabsTrigger value="stock" className={TAB}>Stock</TabsTrigger>}
          </TabsList>
          <TabsContent value="overview" className="grid gap-4 p-6 md:grid-cols-2">
            <FactsCard title="Crew" rows={[["Name", c.name], ["Area", c.area ?? "—"], ["Status", c.isActive ? "Active" : "Inactive"]]} />
            <FactsCard title="People" rows={[
              ["Leader", c.leader ? fullName(c.leader) : "—"],
              ["Driver", c.driver ? fullName(c.driver) : "—"],
              ["Members", c.members.length ? c.members.map((m) => fullName(m.user)).join(", ") : "—"],
            ]} />
          </TabsContent>
          <TabsContent value="today" className="p-0">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="h-10 pl-4">Run</TableHead>
                  <TableHead>Job order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Out</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {board.isPending && <TableRow><TableCell colSpan={5} className="pl-4"><Skeleton className="h-8 w-full" /></TableCell></TableRow>}
                {board.isError && <TableRow><TableCell colSpan={5} className="pl-4 text-destructive" role="alert">{board.error.message}</TableCell></TableRow>}
                {board.isSuccess && mine.length === 0 && <TableRow><TableCell colSpan={5} className="pl-4 text-muted-foreground">No dispatches today.</TableCell></TableRow>}
                {mine.map((r, i) => {
                  const href = `/job-orders/${r.jobOrder.id}`;
                  return (
                    <TableRow key={r.id} className="cursor-pointer" onClick={() => router.push(href)}>
                      <TableCell className="pl-4 font-mono font-semibold tabular-nums">{i + 1}</TableCell>
                      <TableCell>
                        <Link href={href} className="font-mono text-[13px] font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>{r.jobOrder.joNumber}</Link>
                        <span className="ml-2 text-xs text-muted-foreground">{JOB_ORDER_TYPE_LABEL[r.jobOrder.type]}</span>
                      </TableCell>
                      <TableCell>{fullName(r.jobOrder.customer)}</TableCell>
                      <TableCell><StageTracker status={r.jobOrder.status} /></TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">{dateTime(r.dispatchedAt, tz)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TabsContent>
          {canSeeStock && (
            <TabsContent value="stock" className="p-0">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="h-10 pl-4">Material</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!c.stockLocationId && <TableRow><TableCell colSpan={2} className="pl-4 text-muted-foreground">No stock location set.</TableCell></TableRow>}
                  {c.stockLocationId && stock.isPending && <TableRow><TableCell colSpan={2} className="pl-4"><Skeleton className="h-8 w-full" /></TableCell></TableRow>}
                  {c.stockLocationId && stock.isError && <TableRow><TableCell colSpan={2} className="pl-4 text-destructive" role="alert">Stock could not be loaded.</TableCell></TableRow>}
                  {c.stockLocationId && stock.isSuccess && held.length === 0 && <TableRow><TableCell colSpan={2} className="pl-4 text-muted-foreground">Nothing on hand.</TableCell></TableRow>}
                  {held.map((b) => (
                    <TableRow key={b.materialId}>
                      <TableCell className="pl-4">{b.material.description}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(b.quantity).toLocaleString("en-PH")}{b.material.kind === "REEL" ? " m" : ""}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TabsContent>
          )}
        </Tabs>
      </Card>
      {editing && <CrewDialog crew={c} onClose={() => setEditing(false)} />}
    </>
  );
}
