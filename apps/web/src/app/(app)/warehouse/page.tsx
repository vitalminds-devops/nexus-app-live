"use client";

import { MATERIAL_KIND_LABEL, MATERIAL_KINDS, type MaterialKind } from "@nexus/shared";
import { Cable, CircleAlert, Package, Plus, Router, Truck, Undo2, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useMemo, useState } from "react";
import { FacetFilter } from "@/components/facet-filter";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { RowActions } from "@/components/row-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdjustDialog } from "@/components/warehouse/adjust-dialog";
import { Qty } from "@/components/warehouse/list-parts";
import { qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type SummaryRow } from "@/lib/warehouse";

const KIND_ICON = { SERIALIZED: Router, REEL: Cable, BULK: Package } satisfies Record<MaterialKind, unknown>;

/** Never add across units: one total per unit, shown as `86 pc` or `86 pc · 5 m` when serialized materials differ in unit. */
function perUnit(rows: SummaryRow[], unitOf: (id: string) => string, get: (r: SummaryRow) => number): Pick<KpiItem, "value" | "unit"> {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(unitOf(r.materialId), (sums.get(unitOf(r.materialId)) ?? 0) + get(r));
  const parts = [...sums];
  if (parts.length <= 1) return { value: parts[0]?.[1] ?? 0, unit: parts[0]?.[0] };
  return { value: parts.map(([u, n]) => `${n.toLocaleString("en-US")} ${u}`).join(" · ") };
}

export default function StockPage() {
  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <Stock />
    </Suspense>
  );
}

function Stock() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const refs = useRefs();
  const summary = useWarehouseQuery<SummaryRow[]>("/stock/summary");
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim().toLowerCase());
  // Kind and category live in the URL so the detail page's back link can restore them.
  const kind = MATERIAL_KINDS.find((k) => k === params.get("kind"));
  const categoryId = params.get("category") ?? undefined;
  const set = (next: { kind?: string; category?: string }) => router.replace(`/warehouse${qs({ kind, category: categoryId, ...next })}`, { scroll: false });
  const [adjusting, setAdjusting] = useState<{ materialId?: string } | null>(null);
  const canAdjust = can(me, "WAREHOUSE", "U");

  const unitOf = (materialId: string) => refs.units.get(refs.materials.get(materialId)?.unitId ?? "")?.name ?? "";
  const rows = summary.data;
  const filtered = (rows ?? []).filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!categoryId || refs.materials.get(r.materialId)?.categoryId === categoryId) &&
      (!q || r.code.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)),
  );

  const kpis = useMemo<KpiItem[]>(() => {
    const unit = (id: string) => refs.units.get(refs.materials.get(id)?.unitId ?? "")?.name ?? "";
    const serialized = (rows ?? []).filter((r) => r.kind === "SERIALIZED");
    const of = (get: (r: SummaryRow) => number) => perUnit(serialized, unit, get);
    return [
      { icon: Warehouse, label: "In warehouses", note: "Serialized units, good", ...of((r) => r.usable.warehouse) },
      { icon: Truck, label: "With crews", note: "Serialized units at crew locations", ...of((r) => r.usable.crew) },
      { icon: CircleAlert, label: "Defective", note: "Serialized units marked defective", ...of((r) => r.serials.defective) },
      { icon: Undo2, label: "Pulled out", note: "Serialized units brought back", ...of((r) => r.serials.pulledOut) },
    ];
  }, [rows, refs.units, refs.materials]);

  const listQuery = qs({ kind, category: categoryId });

  return (
    <>
      <PageHeader
        title="Stock"
        count={rows ? `${rows.length} total materials` : undefined}
        description="What warehouses and crews hold, by material."
        actions={
          <>
            {can(me, "WAREHOUSE", "C") && (
              <>
                <Button asChild className="rounded-full">
                  <Link href="/warehouse/deliveries/new">
                    <Plus /> New delivery
                  </Link>
                </Button>
                <Button asChild variant="outline" className="rounded-full">
                  <Link href="/warehouse/transfers/new">New transfer</Link>
                </Button>
              </>
            )}
            {canAdjust && (
              <Button variant="outline" className="rounded-full" onClick={() => setAdjusting({})}>
                Adjust stock
              </Button>
            )}
          </>
        }
      />

      {!summary.isError && <KpiStrip items={kpis} loading={summary.isPending || refs.isPending} />}

      {summary.isError ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center" role="alert">
            <CircleAlert className="size-8 text-muted-foreground" aria-hidden />
            <p className="max-w-md text-muted-foreground">{summary.error instanceof Error ? summary.error.message : "Could not load stock."}</p>
            <Button variant="outline" onClick={() => void summary.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : rows?.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Package className="size-8 text-muted-foreground" aria-hidden />
            <p className="max-w-md text-muted-foreground">No materials yet.</p>
            {can(me, "WAREHOUSE", "C") && (
              <Button asChild>
                <Link href="/warehouse/setup">Set up materials</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <ListToolbar
            search={{ value: search, onChange: setSearch, placeholder: "Search materials" }}
            facets={
              <>
                <FacetFilter label="Kind" value={kind} onChange={(v) => set({ kind: v })} options={MATERIAL_KINDS.map((k) => ({ value: k, label: MATERIAL_KIND_LABEL[k] }))} />
                <FacetFilter label="Category" value={categoryId} onChange={(v) => set({ category: v })} options={refs.categoryList.filter((c) => c.isActive || c.id === categoryId).map((c) => ({ value: c.id, label: c.name }))} />
              </>
            }
          />
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[760px]">
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="h-10 pl-4">Material</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead className="text-right">Warehouse</TableHead>
                  <TableHead className="text-right">Crew</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Other</TableHead>
                  <TableHead className="hidden text-right xl:table-cell">Installed</TableHead>
                  <TableHead className="w-12 pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.isPending &&
                  Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={7} className="pl-4">
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {filtered.map((r) => {
                  const href = `/warehouse/stock/${r.materialId}${listQuery ? `?list=${encodeURIComponent(listQuery.slice(1))}` : ""}`;
                  const Icon = KIND_ICON[r.kind];
                  const unit = unitOf(r.materialId);
                  return (
                    <TableRow key={r.materialId} className="cursor-pointer" onClick={() => router.push(href)}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold">{r.code.slice(0, 2).toUpperCase()}</div>
                          <div className="min-w-0">
                            <Link href={href} data-open-row aria-label={`Open ${r.code}`} className="block max-w-full truncate rounded-sm font-mono text-[13px] font-medium underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none" onClick={(e) => e.stopPropagation()}>
                              {r.code}
                            </Link>
                            <div className="max-w-64 truncate text-xs text-muted-foreground">{r.description}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        <span className="inline-flex items-center gap-2">
                          <Icon className="size-4" aria-hidden />
                          {MATERIAL_KIND_LABEL[r.kind]}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Qty n={r.usable.warehouse} unit={unit} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Qty n={r.usable.crew} unit={unit} />
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        <Qty n={r.usable.other} unit={unit} />
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums xl:table-cell">{r.kind === "SERIALIZED" ? <Qty n={r.serials.installed} unit={unit} /> : "—"}</TableCell>
                      <TableCell className="pr-3 text-right">
                        <RowActions
                          name={r.code}
                          primary={canAdjust ? { label: "Adjust stock", onSelect: () => setAdjusting({ materialId: r.kind === "BULK" ? r.materialId : undefined }) } : undefined}
                          menu={[{ label: "View movements", onSelect: () => router.push(`/warehouse/movements?materialId=${r.materialId}`) }]}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {summary.data && filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                      No material matches these filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
      {adjusting && <AdjustDialog open onOpenChange={(o) => !o && setAdjusting(null)} materialId={adjusting.materialId} />}
    </>
  );
}
