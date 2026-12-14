"use client";

import { LOCATION_TYPE_LABEL, MATERIAL_KIND_LABEL, MATERIAL_KINDS, MOVEMENT_TYPE_LABEL } from "@nexus/shared";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CircleAlert, Minus, Package, Plus, Search, Truck, Undo2, Warehouse, X } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdjustDialog } from "@/components/warehouse/adjust-dialog";
import { InlineError, Qty } from "@/components/warehouse/list-parts";
import { useIsLarge } from "@/hooks/use-mobile";
import { useRowOpener } from "@/lib/focus";
import { dateTime } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Balance, type Movement, type SummaryRow } from "@/lib/warehouse";

const KPIS = [
  { label: "In warehouses", note: "Serialized units, good", icon: Warehouse, get: (r: SummaryRow) => r.usable.warehouse },
  { label: "With crews", note: "Serialized units at crew locations", icon: Truck, get: (r: SummaryRow) => r.usable.crew },
  { label: "Defective", note: "Serialized units marked defective", icon: CircleAlert, get: (r: SummaryRow) => r.serials.defective },
  { label: "Pulled out", note: "Serialized units brought back", icon: Undo2, get: (r: SummaryRow) => r.serials.pulledOut },
];

const tile = "flex shrink-0 items-center justify-center rounded-md bg-muted font-medium";
const panelLabel = "text-[13px] font-semibold uppercase tracking-[0.04em] text-muted-foreground";

export default function StockPage() {
  const me = useMe();
  const refs = useRefs();
  const summary = useWarehouseQuery<SummaryRow[]>("/stock/summary");
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim().toLowerCase());
  const [kind, setKind] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const large = useIsLarge();
  const opener = useRowOpener(() => document.getElementById("stock-search"));
  const heading = useRef<HTMLHeadingElement>(null);
  // The aside keeps its place on large screens: move focus into it when a material is picked.
  useEffect(() => {
    if (large && selectedId) heading.current?.focus();
  }, [large, selectedId]);
  const close = () => {
    setSelectedId(null);
    if (large) opener.restore();
  };

  const unitOf = (materialId: string) => refs.units.get(refs.materials.get(materialId)?.unitId ?? "")?.name ?? "";
  const rows = summary.data;
  const selected = rows?.find((r) => r.materialId === selectedId) ?? null;

  // Never add across units: sum per unit, so a card shows one line per unit in use.
  const kpis = useMemo(
    () =>
      KPIS.map((k) => {
        const perUnit = new Map<string, number>();
        for (const r of (rows ?? []).filter((r) => r.kind === "SERIALIZED")) {
          const u = refs.units.get(refs.materials.get(r.materialId)?.unitId ?? "")?.name ?? "";
          perUnit.set(u, (perUnit.get(u) ?? 0) + k.get(r));
        }
        return { ...k, lines: [...perUnit] };
      }),
    [rows, refs.units, refs.materials],
  );

  const filtered = (rows ?? []).filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!categoryId || refs.materials.get(r.materialId)?.categoryId === categoryId) &&
      (!q || r.code.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)),
  );

  const panel = <StockPanel selected={selected} onClose={close} unitOf={unitOf} headingRef={heading} />;

  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1">
        <PageHeader
          title="Stock"
          description="What warehouses and crews hold, by material."
          actions={
            <>
              {can(me, "WAREHOUSE", "C") && (
                <>
                  <Button asChild>
                    <Link href="/warehouse/deliveries/new">
                      <Plus /> New delivery
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/warehouse/transfers/new">New transfer</Link>
                  </Button>
                </>
              )}
              {can(me, "WAREHOUSE", "U") && (
                <Button variant="outline" onClick={() => setAdjusting(true)}>
                  Adjust stock
                </Button>
              )}
            </>
          }
        />

        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {summary.isError
            ? null
            : summary.isPending || refs.isPending
            ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[108px] rounded-xl" />)
            : kpis.map((k) => (
                <Card key={k.label} className="gap-1 p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <k.icon className="size-5 text-muted-foreground" aria-hidden />
                    <span className="text-sm text-muted-foreground">{k.label}</span>
                  </div>
                  {k.lines.length === 0 ? (
                    <div className="text-[28px] leading-8 font-semibold tabular-nums">0</div>
                  ) : (
                    k.lines.map(([unit, n]) => (
                      <div key={unit} className="text-[28px] leading-8 font-semibold tabular-nums">
                        {n.toLocaleString("en-US")} {unit && <span className="text-base font-medium text-muted-foreground">{unit}</span>}
                      </div>
                    ))
                  )}
                  <p className="text-xs text-muted-foreground">{k.note}</p>
                </Card>
              ))}
        </div>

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
            <div className="mb-4 flex flex-wrap gap-3">
              <div className="relative min-w-60 flex-1 sm:max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="stock-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by code or description" className="h-10 bg-background pl-9" aria-label="Search materials" />
              </div>
              <NativeSelect aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                <NativeSelectOption value="">All kinds</NativeSelectOption>
                {MATERIAL_KINDS.map((k) => (
                  <NativeSelectOption key={k} value={k}>
                    {MATERIAL_KIND_LABEL[k]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <NativeSelectOption value="">All categories</NativeSelectOption>
                {refs.categoryList
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <NativeSelectOption key={c.id} value={c.id}>
                      {c.name}
                    </NativeSelectOption>
                  ))}
              </NativeSelect>
            </div>

            <Card className="overflow-hidden p-0">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Material</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead className="text-right">Warehouse</TableHead>
                    <TableHead className="text-right">Crew</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Other</TableHead>
                    <TableHead className="hidden pr-4 text-right xl:table-cell">Installed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.isPending &&
                    Array.from({ length: 5 }, (_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={6} className="pl-4">
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))}
                  {filtered.map((r) => (
                    <TableRow key={r.materialId} data-state={selectedId === r.materialId ? "selected" : undefined} aria-current={selectedId === r.materialId ? "true" : undefined} className="cursor-pointer" onClick={(e) => {
                      opener.remember(e.currentTarget);
                      setSelectedId(r.materialId);
                    }}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <div className={`${tile} size-8 text-xs`}>{r.code.slice(0, 2).toUpperCase()}</div>
                          <div className="min-w-0">
                            <button type="button" aria-pressed={selectedId === r.materialId} onClick={() => setSelectedId(r.materialId)} className="block max-w-full truncate rounded-sm text-left font-medium focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                              {r.code}
                            </button>
                            <div className="max-w-64 truncate text-xs text-muted-foreground">{r.description}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone="neutral">{MATERIAL_KIND_LABEL[r.kind]}</StatusBadge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Qty n={r.usable.warehouse} unit={unitOf(r.materialId)} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Qty n={r.usable.crew} unit={unitOf(r.materialId)} />
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        <Qty n={r.usable.other} unit={unitOf(r.materialId)} />
                      </TableCell>
                      <TableCell className="hidden pr-4 text-right tabular-nums xl:table-cell">{r.kind === "SERIALIZED" ? <Qty n={r.serials.installed} unit={unitOf(r.materialId)} /> : "—"}</TableCell>
                    </TableRow>
                  ))}
                  {summary.data && filtered.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                        No material matches these filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Card>
          </>
        )}
      </div>

      {large ? (
        <aside className="w-90 shrink-0">{panel}</aside>
      ) : (
        <Sheet open={!!selected} onOpenChange={(o) => !o && setSelectedId(null)}>
          <SheetContent
            showCloseButton={false}
            className="overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
            onCloseAutoFocus={(e) => {
              if (opener.restore()) e.preventDefault();
            }}
          >
            <SheetTitle className="sr-only">Material stock</SheetTitle>
            {panel}
          </SheetContent>
        </Sheet>
      )}
      <AdjustDialog open={adjusting} onOpenChange={setAdjusting} materialId={selected?.kind === "BULK" ? selected.materialId : undefined} />
    </div>
  );
}

function StockPanel({ selected, onClose, unitOf, headingRef }: { selected: SummaryRow | null; onClose: () => void; unitOf: (materialId: string) => string; headingRef: RefObject<HTMLHeadingElement | null> }) {
  const large = useIsLarge();
  const me = useMe();
  const refs = useRefs();
  const id = selected?.materialId;
  const balances = useWarehouseQuery<Balance[]>("/stock/balances", { materialId: id }, !!id);
  // Below 1024 px "nothing selected" shows no panel, so skip the recent feed there.
  const movements = useWarehouseQuery<Movement[]>("/stock/movements", { materialId: id, limit: 10 }, !!id || large);
  const tz = me.tenant?.timezone;
  const viewAll = useRef<HTMLAnchorElement>(null);

  if (!selected && !large) return null;
  const unit = id ? unitOf(id) : "";

  return (
    <Card className="gap-0 p-0 lg:sticky lg:top-8">
      {selected && (
        <>
          <div className="flex items-start gap-3 p-5">
            <div className={`${tile} size-10`}>{selected.code.slice(0, 2).toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <h2 ref={headingRef} tabIndex={-1} className="truncate text-lg font-semibold outline-none">
                {selected.code}
              </h2>
              <div className="truncate text-sm text-muted-foreground">{selected.description}</div>
              <div className="mt-1">
                <StatusBadge tone="neutral">{MATERIAL_KIND_LABEL[selected.kind]}</StatusBadge>
              </div>
            </div>
            <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
              <X />
            </Button>
          </div>
          {selected.kind === "SERIALIZED" && (
            <Section title="Serialized units">
              <dl className="space-y-2.5 text-sm">
                {(
                  [
                    ["Installed", selected.serials.installed],
                    ["Defective", selected.serials.defective],
                    ["Pulled out", selected.serials.pulledOut],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-medium tabular-nums">{v.toLocaleString("en-US")}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          )}
          <Section title="Balances by location">
            {balances.isError ? (
              <InlineError error={balances.error} message="Could not load balances." onRetry={() => void balances.refetch()} focusAfter={() => headingRef.current} />
            ) : balances.isPending ? (
              <Skeleton className="h-16 w-full" />
            ) : balances.data?.length ? (
              <dl className="space-y-2.5 text-sm">
                {balances.data.map((b) => (
                  <div key={b.locationId} className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">
                      {b.location.name}
                      <div className="text-xs">{LOCATION_TYPE_LABEL[b.location.type]}</div>
                    </dt>
                    <dd className="font-medium tabular-nums">
                      <Qty n={b.quantity} unit={unit} />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">No stock at any location.</p>
            )}
          </Section>
        </>
      )}
      <Section
        title={selected ? "Latest movements" : "Recent movements"}
        action={
          <Link ref={viewAll} href={selected ? `/warehouse/movements?materialId=${selected.materialId}` : "/warehouse/movements"} className="inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
            View all <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      >
        {movements.isError ? (
          <InlineError error={movements.error} message="Could not load movements." onRetry={() => void movements.refetch()} focusAfter={() => headingRef.current ?? viewAll.current} />
        ) : movements.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : movements.data?.length ? (
          <ul>
            {movements.data.map((m) => {
              const Icon = m.quantity > 0 ? ArrowDownLeft : m.quantity < 0 ? ArrowUpRight : Minus;
              return (
                <li key={m.id} className="flex items-start gap-3 py-2">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
                    <Icon className="size-4" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{MOVEMENT_TYPE_LABEL[m.type]}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {/* The header already names the selected material. */}
                      {selected ? "" : `${refs.materials.get(m.materialId)?.code ?? "—"} · `}
                      {refs.locations.get(m.locationId)?.name ?? "—"}
                    </div>
                  </div>
                  <div className="shrink-0 text-right whitespace-nowrap">
                    <div className="text-sm font-medium tabular-nums">
                      <Qty n={m.quantity} unit={unitOf(m.materialId)} signed />
                    </div>
                    <div className="text-xs text-muted-foreground">{dateTime(m.createdAt, tz)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No movements yet.</p>
        )}
      </Section>
    </Card>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t px-5 py-4 first:border-t-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className={panelLabel}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
