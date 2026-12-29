"use client";

import { ArrowLeftRight, Boxes, Plus, Truck, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { FacetFilter } from "@/components/facet-filter";
import { KpiStrip } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { DATE_PRESETS, presetRange, type DatePreset } from "@/components/warehouse/detail-parts";
import { LoadError } from "@/components/warehouse/list-parts";
import { ListTable, OpenLink } from "@/components/warehouse/list-table";
import { dateTime, fullName, qs, today } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Transfer } from "@/lib/warehouse";

export default function TransfersPage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <Transfers />
    </Suspense>
  );
}

function Transfers() {
  const me = useMe();
  const refs = useRefs();
  const tz = me.tenant?.timezone;
  const router = useRouter();
  const params = useSearchParams();
  const fromLocationId = params.get("fromLocationId") ?? undefined;
  const toLocationId = params.get("toLocationId") ?? undefined;
  const range = DATE_PRESETS.find((p) => p.value === params.get("range"))?.value;
  const cursor = useCursor();
  const { from, to } = presetRange(range, today(tz ?? "UTC"));
  const list = useWarehouseQuery<Transfer[]>("/transfers", { fromLocationId, toLocationId, from, to, after: cursor.after, limit: PAGE_SIZE });
  const filtered = !!(fromLocationId || toLocationId || range);
  const rows = list.data;
  const listQuery = qs({ fromLocationId, toLocationId, range });
  const set = (next: Record<string, string | undefined>) => {
    cursor.reset();
    router.replace(`/warehouse/transfers${qs({ fromLocationId, toLocationId, range, ...next })}`, { scroll: false });
  };
  const locations = refs.locationList.map((l) => ({ value: l.id, label: l.name }));

  // KPIs read the loaded page; tenant-wide numbers come with the summary endpoints.
  const kpis = [
    { icon: ArrowLeftRight, label: "Transfers", value: rows?.length ?? 0, note: "On this page" },
    { icon: Boxes, label: "Locations", value: new Set(rows?.flatMap((t) => [t.fromLocationId, t.toLocationId])).size, note: "Sent from or to" },
    { icon: Truck, label: "To crews", value: rows?.filter((t) => refs.locations.get(t.toLocationId)?.type === "CREW").length ?? 0, note: "On this page" },
    { icon: Warehouse, label: "Between warehouses", value: rows?.filter((t) => refs.locations.get(t.fromLocationId)?.type === "WAREHOUSE" && refs.locations.get(t.toLocationId)?.type === "WAREHOUSE").length ?? 0, note: "On this page" },
  ];

  return (
    <div>
      <PageHeader
        title="Transfers"
        count={rows ? `${rows.length} transfers on this page` : undefined}
        description="Stock moved between locations."
        actions={
          can(me, "WAREHOUSE", "C") && (
            <Button asChild className="rounded-full">
              <Link href="/warehouse/transfers/new">
                <Plus /> New transfer
              </Link>
            </Button>
          )
        }
      />
      <KpiStrip items={kpis} loading={list.isPending} />
      <ListToolbar
        facets={
          <>
            <FacetFilter label="From" value={fromLocationId} onChange={(v) => set({ fromLocationId: v })} options={locations} />
            <FacetFilter label="To" value={toLocationId} onChange={(v) => set({ toLocationId: v })} options={locations} />
            <FacetFilter<DatePreset> label="Date" value={range} onChange={(v) => set({ range: v })} options={DATE_PRESETS} />
          </>
        }
      />
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          {/* No row actions: transfers are never edited, so there is no actions column. */}
          <ListTable label="Transfers table" columns={["Date", "From", "To", "Remarks", "Created by"]} min={720} pending={list.isPending} empty={rows?.length === 0 ? (filtered ? "No transfer matches these filters." : "No transfers yet.") : undefined}>
            {rows?.map((t) => {
              const href = `/warehouse/transfers/${t.id}${listQuery ? `?list=${encodeURIComponent(listQuery.slice(1))}` : ""}`;
              return (
                <TableRow key={t.id} className="cursor-pointer" onClick={() => router.push(href)}>
                  <TableCell className="pl-4 whitespace-nowrap">
                    <OpenLink href={href}>{dateTime(t.createdAt, tz)}</OpenLink>
                  </TableCell>
                  <TableCell>{t.fromLocation.name}</TableCell>
                  <TableCell>{t.toLocation.name}</TableCell>
                  <TableCell className="max-w-64 truncate">{t.remarks || "—"}</TableCell>
                  <TableCell className="pr-4">{fullName(t.createdBy)}</TableCell>
                </TableRow>
              );
            })}
          </ListTable>
          <CursorPager cursor={cursor} rows={rows} />
        </>
      )}
    </div>
  );
}
