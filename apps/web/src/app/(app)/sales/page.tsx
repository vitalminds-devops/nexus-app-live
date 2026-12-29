"use client";

import { JOB_ORDER_STATUS_LABEL, LEAD_STATUS_LABEL, LEAD_STATUSES, type LeadStatus } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, ChevronRight, ClipboardCheck, Plus, ShieldCheck, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useRef, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { FacetFilter } from "@/components/facet-filter";
import { JobOrderQueue, useJobOrderCounts } from "@/components/job-order-queue";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { CloseDealDialog, LeadDialog } from "@/components/lead-dialogs";
import { LeadStatusGlyph } from "@/components/lead-status";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { RowActions } from "@/components/row-actions";
import { StageTracker } from "@/components/stage-tracker";
import { StatusGlyph } from "@/components/status-glyph";
import { LoadError } from "@/components/warehouse/list-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { date, fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Lead } from "@/lib/types";

const QUEUES = [
  { status: "FOR_VERIFICATION", empty: "Nothing to verify.", hint: "Sales support checks the close deal and its KYC, then sends it to validation." },
  {
    status: "FOR_VALIDATION",
    empty: "Nothing to validate.",
    hint: "The account is validated before confirmation. A deal can go back to verification or be blacklisted.",
  },
  { status: "FOR_CONFIRMATION", empty: "Nothing to confirm.", hint: "The installation schedule is confirmed with the customer, then the job order goes to dispatch." },
] as const;

const TABS = ["leads", ...QUEUES.map((q) => q.status)] as const;
type Tab = (typeof TABS)[number];

const tabClass =
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:border-transparent data-active:text-foreground group-data-horizontal/tabs:after:bottom-[-1px]";

const SHOWS = [
  ["open", "Open leads"],
  ["closed", "Closed deals"],
  ["all", "All"],
] as const;
type Show = (typeof SHOWS)[number][0];

/** Sales pipeline (CRM F1–F4): leads, close deal, and the verification → validation → confirmation queues (0002). */
export default function PipelinePage() {
  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <Pipeline />
    </Suspense>
  );
}

function Pipeline() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const [newLead, setNewLead] = useState(false);
  const counts = useJobOrderCounts();
  // The open tab lives in the URL so it survives a refresh and can be linked to.
  const param = params.get("tab");
  const tab: Tab = TABS.includes(param as Tab) ? (param as Tab) : "leads";
  const select = (value: string) => router.replace(`?tab=${value}`, { scroll: false });
  // Open leads: one read of up to 100 (no summary endpoint yet), so a full read shows "100+".
  const open = useQuery({
    queryKey: ["leads", "open-count"],
    queryFn: () => api<Lead[]>("GET", `/leads${qs({ closed: "false", limit: 100 })}`),
  });
  const n = (s: (typeof QUEUES)[number]["status"]) => counts.data?.[s] ?? 0;
  const kpis: KpiItem[] = [
    { icon: Users, label: "Open leads", value: open.data ? (open.data.length === 100 ? "100+" : open.data.length) : 0, note: "Not yet closed" },
    { icon: ClipboardCheck, label: "To verify", value: n("FOR_VERIFICATION"), note: "Close deals to check" },
    { icon: ShieldCheck, label: "To validate", value: n("FOR_VALIDATION"), note: "Before confirmation" },
    { icon: CalendarCheck, label: "To confirm", value: n("FOR_CONFIRMATION"), note: "Schedule with customer" },
  ];

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Leads and close deals, then verification, validation and confirmation before dispatch."
        actions={
          can(me, "SALES", "C") && (
            <Button
              className="rounded-full"
              onClick={() => {
                select("leads"); // where the new lead will appear
                setNewLead(true);
              }}
            >
              <Plus /> New lead
            </Button>
          )
        }
      />
      {!counts.isError && !open.isError && <KpiStrip items={kpis} loading={counts.isPending || open.isPending} />}
      <Tabs value={tab} onValueChange={select} className="gap-4">
        {/* Scrolls inside itself on phones; the page never scrolls sideways (DESIGN-SYSTEM § 5.1). */}
        <div className="overflow-x-auto overflow-y-hidden border-b">
          <TabsList variant="line" aria-label="Pipeline views" className="group-data-horizontal/tabs:h-11 gap-0 p-0">
            <TabsTrigger value="leads" className={tabClass}>
              <Users aria-hidden /> Leads
            </TabsTrigger>
            {QUEUES.map((q) => (
              <Fragment key={q.status}>
                {/* The stages in order: a deal moves left to right. */}
                <ChevronRight aria-hidden className="size-4 flex-none text-muted-foreground" />
                <TabsTrigger value={q.status} className={tabClass}>
                  {JOB_ORDER_STATUS_LABEL[q.status].replace("For ", "")}
                  <TabCount value={counts.data ? (counts.data[q.status] ?? 0) : undefined} />
                </TabsTrigger>
              </Fragment>
            ))}
          </TabsList>
        </div>
        <TabsContent value="leads">
          <LeadsTab />
        </TabsContent>
        {QUEUES.map((q) => (
          <TabsContent key={q.status} value={q.status}>
            <p className="mb-4 text-sm text-muted-foreground">{q.hint}</p>
            <JobOrderQueue status={q.status} empty={q.empty} />
          </TabsContent>
        ))}
      </Tabs>
      {newLead && <LeadDialog onClose={() => setNewLead(false)} />}
    </>
  );
}

function TabCount({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  return (
    <Badge variant={value ? "default" : "secondary"} className="tabular-nums">
      {value}
      <span className="sr-only"> job orders</span>
    </Badge>
  );
}

function LeadsTab() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  // Status, show and the page live in the URL so the lead page's back crumb restores them.
  const status = LEAD_STATUSES.find((s) => s === params.get("status"));
  const show = SHOWS.find(([v]) => v === params.get("show"))?.[0] ?? "open";
  const cursor = useCursor(params.get("pages")?.split(",").filter(Boolean));
  const [dialog, setDialog] = useState<{ kind: "edit" | "close"; lead: Lead } | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const list = useQuery({
    queryKey: ["leads", status, show, cursor.after],
    queryFn: () => api<Lead[]>("GET", `/leads${qs({ status, closed: show === "all" ? undefined : show === "closed" ? "true" : "false", after: cursor.after, limit: PAGE_SIZE })}`),
  });
  const canCreate = can(me, "SALES", "C");
  const canEdit = can(me, "SALES", "U");
  const tz = me.tenant?.timezone;
  const filtered = Boolean(status) || show !== "open";
  const set = (next: { status?: LeadStatus; show?: Show }) => {
    cursor.reset();
    router.replace(`/sales${qs({ tab: "leads", status: next.status, show: next.show === "open" ? undefined : next.show })}`, { scroll: false });
  };
  const back = qs({ tab: "leads", status, show: show === "open" ? undefined : show, pages: cursor.stack.join(",") || undefined });

  return (
    <>
      <ListToolbar
        facets={<>
          <FacetFilter label="Status" value={status} onChange={(s) => set({ status: s, show })} options={LEAD_STATUSES.map((v) => ({ value: v, label: LEAD_STATUS_LABEL[v] }))} />
          {/* Open leads are the work list; closed deals are followed through their job order. */}
          <div role="group" aria-label="Show" className="inline-flex gap-1 rounded-full border bg-background p-1">
            {SHOWS.map(([value, label]) => (
              <Button key={value} type="button" size="sm" variant={show === value ? "default" : "ghost"} aria-pressed={show === value} onClick={() => set({ status, show: value })} className="rounded-full">
                {label}
              </Button>
            ))}
          </div>
          {filtered && (
            <Button variant="ghost" onClick={() => set({})}>
              <X /> Clear filters
            </Button>
          )}
        </>}
      />
      {list.isPending && <p role="status" className="sr-only">Loading leads</p>}
      <div ref={region} tabIndex={-1} className="outline-none">
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => {
            // Retry disappears with the error; keep focus on the list region.
            region.current?.focus();
            void list.refetch();
          }} />
        ) : (
          <Card className="overflow-hidden p-0">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="h-10 pl-4">Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Job order</TableHead>
                  <TableHead className="hidden md:table-cell">JO status</TableHead>
                  <TableHead className="hidden lg:table-cell">Plan</TableHead>
                  <TableHead className="hidden xl:table-cell">Remarks</TableHead>
                  <TableHead className="hidden sm:table-cell">Created</TableHead>
                  <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending && Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8} className="pl-4"><Skeleton className="h-8 w-full" /></TableCell>
                  </TableRow>
                ))}
                {list.data?.map((lead) => {
                  const jo = lead.jobOrder;
                  const href = `/sales/leads/${lead.id}${back ? `?list=${encodeURIComponent(back.slice(1))}` : ""}`;
                  const name = fullName(lead.customer);
                  return (
                    <TableRow key={lead.id} className="cursor-pointer" onClick={() => router.push(href)}>
                      <TableCell className="pl-4 whitespace-nowrap">
                        <Link href={href} data-open-row aria-label={`Open ${name}`} className="font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>
                          {name}
                        </Link>
                        <span className="ml-2 text-xs text-muted-foreground tabular-nums">{lead.customer.mobileNumber ?? ""}</span>
                      </TableCell>
                      <TableCell>
                        {jo ? <StatusGlyph shape="check" tone="success">Closed deal</StatusGlyph> : <LeadStatusGlyph status={lead.status} />}
                      </TableCell>
                      <TableCell className="hidden font-mono text-[13px] font-medium whitespace-nowrap md:table-cell">{jo ? jo.joNumber : <span className="font-sans font-normal text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="hidden md:table-cell">{jo ? <StageTracker status={jo.status} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                      {/* The plan is chosen at close deal, so open leads have none (DATA-MAPPING § job orders). */}
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">{jo?.plan ? `${jo.plan.family} · ${jo.plan.name}` : "—"}</TableCell>
                      <TableCell className="hidden max-w-56 truncate text-muted-foreground xl:table-cell">{lead.remarks ?? "—"}</TableCell>
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">{date(lead.createdAt, tz)}</TableCell>
                      <TableCell className="pr-3 text-right">
                        <RowActions
                          name={name}
                          primary={jo
                            ? (can(me, "JOB_ORDERS", "R") ? { label: "View job order", onSelect: () => router.push(`/job-orders/${jo.id}`) } : undefined)
                            : canCreate ? { label: "Close deal", onSelect: () => setDialog({ kind: "close", lead }) } : undefined}
                          menu={!jo && canEdit ? [{ label: "Edit lead", onSelect: () => setDialog({ kind: "edit", lead }) }] : []}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {list.isSuccess && list.data.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="whitespace-normal">
                      <Empty>
                        <EmptyHeader>
                          <EmptyTitle>No leads here.</EmptyTitle>
                        </EmptyHeader>
                      </Empty>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        )}
        <CursorPager cursor={cursor} rows={list.data} />
      </div>
      {dialog?.kind === "edit" && <LeadDialog lead={dialog.lead} onClose={() => setDialog(null)} />}
      {/* After close deal the lead leaves the open list: the new job order is where the deal goes on. */}
      {dialog?.kind === "close" && <CloseDealDialog lead={dialog.lead} onClose={() => setDialog(null)} onClosed={(id) => router.push(`/job-orders/${id}`)} />}
    </>
  );
}
