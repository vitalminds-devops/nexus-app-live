"use client";

import { SERIAL_STATUSES, SERIAL_STATUS_LABEL, type SerialStatus } from "@nexus/shared";
import { Check, CircleAlert, CircleDashed, Gauge, Package, Truck, Undo2, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useEffect, useMemo, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { FacetFilter } from "@/components/facet-filter";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { RowActions } from "@/components/row-actions";
import { ScrollableTable } from "@/components/scrollable-table";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadError } from "@/components/warehouse/list-parts";
import { ReelBar, reelNearlyEmpty, ReelStatusGlyph, SerialStatusGlyph, useSerialActions } from "@/components/warehouse/serial-parts";
import { qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Reel, type Serial, type SummaryRow } from "@/lib/warehouse";

const TAB = "flex-none gap-2 px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";
const OPEN = "rounded-sm font-mono text-[13px] font-medium underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

type Filters = { status?: SerialStatus; materialId?: string; locationId?: string };

export default function SerialsPage() {
  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <SerialsAndReels />
    </Suspense>
  );
}

function Loading({ cols }: { cols: number }) {
  return Array.from({ length: 5 }, (_, i) => (
    <TableRow key={i}>
      <TableCell colSpan={cols} className="pl-4">
        <Skeleton className="h-8 w-full" />
      </TableCell>
    </TableRow>
  ));
}

function Count({ n }: { n: number | undefined }) {
  return n === undefined ? null : <span className="rounded-full bg-muted px-2 py-px text-xs font-medium tabular-nums">{n.toLocaleString("en-US")}</span>;
}

function SerialsAndReels() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = params.get("tab") === "reels" ? "reels" : "serials";
  const filters: Filters = {
    status: SERIAL_STATUSES.find((s) => s === params.get("status")),
    materialId: params.get("materialId") ?? undefined,
    locationId: params.get("locationId") ?? undefined,
  };
  const summary = useWarehouseQuery<SummaryRow[]>("/stock/summary");
  const reels = useWarehouseQuery<Reel[]>("/reels");
  const [count, setCount] = useState<string>();
  // The API pages serials without totals, so the tab count comes from the stock summary (every status of the serialized materials).
  const serialCount = summary.data?.filter((r) => r.kind === "SERIALIZED").reduce((t, r) => t + r.usable.warehouse + r.usable.crew + r.usable.other + r.serials.installed + r.serials.defective + r.serials.pulledOut + r.serials.terminated, 0);
  const set = (next: Partial<Filters> & { tab?: string }) => {
    const merged = { tab, ...filters, ...next };
    router.replace(`/warehouse/serials${qs({ ...merged, tab: merged.tab === "reels" ? "reels" : undefined })}`, { scroll: false });
  };

  return (
    <>
      <PageHeader title="Serials & reels" count={count} description="Every serialized unit and cable reel, and where it is." />
      <Tabs value={tab} onValueChange={(t) => set({ tab: t, status: undefined, materialId: undefined, locationId: undefined })} className="gap-0">
        <TabsList variant="line" aria-label="Serials and reels" className="group-data-horizontal/tabs:h-11 mb-4 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-0 py-0 [scrollbar-width:none]">
          <TabsTrigger value="serials" className={TAB}>
            Serials <Count n={serialCount} />
          </TabsTrigger>
          <TabsTrigger value="reels" className={TAB}>
            Reels <Count n={reels.data?.length} />
          </TabsTrigger>
        </TabsList>
        <TabsContent value={tab}>
          {tab === "serials" ? <Serials filters={filters} set={set} summary={summary.data} onCount={setCount} initialPages={params.get("pages")?.split(",").filter(Boolean)} /> : <Reels filters={filters} set={set} all={reels} onCount={setCount} />}
        </TabsContent>
      </Tabs>
    </>
  );
}

function Facets({ filters, set, serials }: { filters: Filters; set: (n: Partial<Filters>) => void; serials: boolean }) {
  const refs = useRefs();
  return (
    <>
      {serials && <FacetFilter label="Status" value={filters.status} onChange={(status) => set({ status })} options={SERIAL_STATUSES.map((s) => ({ value: s, label: SERIAL_STATUS_LABEL[s] }))} />}
      <FacetFilter label="Material" value={filters.materialId} onChange={(materialId) => set({ materialId })} options={refs.materialList.filter((m) => m.kind === (serials ? "SERIALIZED" : "REEL") || m.id === filters.materialId).map((m) => ({ value: m.id, label: m.code }))} />
      <FacetFilter label="Location" value={filters.locationId} onChange={(locationId) => set({ locationId })} options={refs.locationList.map((l) => ({ value: l.id, label: l.name }))} />
    </>
  );
}

function Serials({ filters, set, summary, onCount, initialPages }: { filters: Filters; set: (n: Partial<Filters>) => void; summary: SummaryRow[] | undefined; onCount: (s: string | undefined) => void; /** Cursors of the pages already walked, to come back to a page. */ initialPages?: string[] }) {
  const me = useMe();
  const canFix = can(me, "WAREHOUSE", "U");
  const router = useRouter();
  const refs = useRefs();
  const actions = useSerialActions();
  const cursor = useCursor(initialPages);
  const [search, setSearch] = useState("");
  const serialNo = useDeferredValue(search.trim());
  const list = useWarehouseQuery<Serial[]>("/serials", { serialNo: serialNo || undefined, ...filters, after: cursor.after, limit: PAGE_SIZE });
  // Every filter change goes back to page 1.
  const change = (next: Partial<Filters>) => {
    cursor.reset();
    set(next);
  };
  const filtered = !!(serialNo || filters.status || filters.materialId || filters.locationId);
  const cols = canFix ? 6 : 5;
  const listQuery = qs({ ...filters, pages: cursor.stack.join(",") || undefined });

  const kpis = useMemo<KpiItem[]>(() => {
    const rows = (summary ?? []).filter((r) => r.kind === "SERIALIZED");
    const sum = (get: (r: SummaryRow) => number) => rows.reduce((t, r) => t + get(r), 0);
    return [
      { icon: Check, label: "In stock", value: sum((r) => r.usable.warehouse + r.usable.crew + r.usable.other), unit: "units", note: "Good, usable" },
      { icon: Warehouse, label: "Installed", value: sum((r) => r.serials.installed), unit: "units", note: "At customers" },
      { icon: CircleAlert, label: "Defective", value: sum((r) => r.serials.defective), unit: "units", note: "Marked defective" },
      { icon: Undo2, label: "Pulled out", value: sum((r) => r.serials.pulledOut), unit: "units", note: "Brought back" },
    ];
  }, [summary]);

  // The line under the title counts what is on screen (cursor-paged lists say "on this page").
  const n = list.data?.length;
  useEffect(() => onCount(n === undefined ? undefined : `${n} serials on this page`), [n, onCount]);

  return (
    <>
      <KpiStrip items={kpis} loading={!summary} />
      <ListToolbar
        search={{ value: search, onChange: (v) => { setSearch(v); cursor.reset(); }, placeholder: "Search serial numbers" }}
        facets={<Facets filters={filters} set={change} serials />}
      />
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <ScrollableTable label="Serials table" className="min-w-[760px]">
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="h-10 pl-4">Serial no.</TableHead>
                  <TableHead>MAC address</TableHead>
                  <TableHead>Material</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className={canFix ? undefined : "pr-4"}>Location</TableHead>
                  {canFix && (
                    <TableHead className="w-12 pr-4">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending && <Loading cols={cols} />}
                {list.data?.map((s) => {
                  const href = `/warehouse/serials/${s.id}${listQuery ? `?list=${encodeURIComponent(listQuery.slice(1))}` : ""}`;
                  return (
                    <TableRow key={s.id} className="cursor-pointer" onClick={() => router.push(href)}>
                      <TableCell className="pl-4">
                        <Link href={href} data-open-row className={OPEN} onClick={(e) => e.stopPropagation()}>
                          {s.serialNo}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-[13px] text-muted-foreground">{s.macAddress ?? <span className="font-sans">—</span>}</TableCell>
                      <TableCell>{refs.materials.get(s.materialId)?.code ?? "—"}</TableCell>
                      <TableCell>
                        <SerialStatusGlyph status={s.status} />
                      </TableCell>
                      <TableCell className={canFix ? "text-muted-foreground" : "pr-4 text-muted-foreground"}>{s.locationId ? (refs.locations.get(s.locationId)?.name ?? "—") : "Installed"}</TableCell>
                      {canFix && (
                        <TableCell className="pr-3 text-right">
                          <RowActions name={s.serialNo} primary={{ label: "Fix serial", onSelect: () => actions.fix(s) }} menu={actions.menu(s)} />
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                      {filtered ? "No serial matches these filters." : "No serials yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </ScrollableTable>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
      {actions.dialogs}
    </>
  );
}

function Reels({ filters, set, all, onCount }: { filters: Filters; set: (n: Partial<Filters>) => void; all: ReturnType<typeof useWarehouseQuery<Reel[]>>; onCount: (s: string | undefined) => void }) {
  const me = useMe();
  const canSet = can(me, "WAREHOUSE", "U");
  const router = useRouter();
  const refs = useRefs();
  const actions = useSerialActions();
  const cols = canSet ? 6 : 5;
  // The whole list is read once (it is unpaged) and filtered here.
  const rows = (all.data ?? []).filter((r) => (!filters.materialId || r.materialId === filters.materialId) && (!filters.locationId || r.locationId === filters.locationId));
  const listQuery = qs({ tab: "reels", materialId: filters.materialId, locationId: filters.locationId });

  const kpis = useMemo<KpiItem[]>(() => {
    const reels = all.data ?? [];
    return [
      { icon: Package, label: "Reels", value: reels.length, note: "In use or stored" },
      { icon: Gauge, label: "Metres left", value: reels.reduce((t, r) => t + r.remainingMeters, 0), unit: "m", note: "Across all reels" },
      { icon: CircleDashed, label: "Nearly empty", value: reels.filter(reelNearlyEmpty).length, unit: "reels", note: "Under 10% left" },
      { icon: Truck, label: "On crews", value: reels.filter((r) => refs.locations.get(r.locationId)?.type === "CREW").length, unit: "reels", note: "At crew locations" },
    ];
  }, [all.data, refs.locations]);

  const n = all.data ? rows.length : undefined;
  useEffect(() => onCount(n === undefined ? undefined : `${n} reels on this page`), [n, onCount]);

  return (
    <>
      <KpiStrip items={kpis} loading={all.isPending} />
      <ListToolbar facets={<Facets filters={filters} set={set} serials={false} />} />
      {all.isError ? (
        <LoadError error={all.error} onRetry={() => void all.refetch()} />
      ) : (
        <Card className="overflow-hidden p-0">
          <ScrollableTable label="Reels table" className="min-w-[760px]">
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="h-10 pl-4">Reel no.</TableHead>
                <TableHead>Material</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className={canSet ? undefined : "pr-4"}>Remaining</TableHead>
                {canSet && (
                  <TableHead className="w-12 pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {all.isPending && <Loading cols={cols} />}
              {rows.map((r) => {
                const href = `/warehouse/reels/${r.id}?list=${encodeURIComponent(listQuery.slice(1))}`;
                return (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => router.push(href)}>
                    <TableCell className="pl-4">
                      <Link href={href} data-open-row className={OPEN} onClick={(e) => e.stopPropagation()}>
                        {r.reelNo}
                      </Link>
                    </TableCell>
                    <TableCell>{refs.materials.get(r.materialId)?.code ?? "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{refs.locations.get(r.locationId)?.name ?? "—"}</TableCell>
                    <TableCell>
                      <ReelStatusGlyph reel={r} />
                    </TableCell>
                    <TableCell className={canSet ? "min-w-44" : "min-w-44 pr-4"}>
                      <div className="mb-1.5 text-sm tabular-nums">
                        {r.remainingMeters.toLocaleString("en-US")} m <span className="text-muted-foreground">of {r.totalMeters.toLocaleString("en-US")} m</span>
                      </div>
                      <ReelBar reel={r} />
                    </TableCell>
                    {canSet && (
                      <TableCell className="pr-3 text-right">
                        <RowActions name={r.reelNo} primary={{ label: "Set remaining", onSelect: () => actions.setRemaining(r) }} />
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
              {all.data && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                    {filters.materialId || filters.locationId ? "No reel matches these filters." : "No reels yet."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </ScrollableTable>
        </Card>
      )}
      {actions.dialogs}
    </>
  );
}
