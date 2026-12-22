"use client";

import { JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useEffect, useRef, useState, type ReactNode } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { DatePicker } from "@/components/date-picker";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError, MaterialLocationFilters, Qty } from "@/components/warehouse/list-parts";
import { materialCount, plural, UndoUsageDialog } from "@/components/warehouse/undo-usage";
import { useIsLarge } from "@/hooks/use-mobile";
import { useRowOpener } from "@/lib/focus";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Usage } from "@/lib/warehouse";

const panelLabel = "text-[13px] font-semibold uppercase tracking-[0.04em] text-muted-foreground";
const serialCount = (u: Usage) => u.lines.filter((l) => l.type === "USAGE" && l.serial).length;

export default function UsagePage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <UsageList />
    </Suspense>
  );
}

function UsageList() {
  const me = useMe();
  const refs = useRefs();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const materialId = params.get("materialId") ?? "";
  const locationId = params.get("locationId") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const reversed = params.get("reversed") === "1";
  const [search, setSearch] = useState(params.get("q") ?? "");
  const q = useDeferredValue(params.get("q") ?? "");
  const cursor = useCursor();
  const [selected, setSelected] = useState<Usage | null>(null);
  const [openJo, setOpenJo] = useState<string | null>(null);
  const large = useIsLarge();
  const opener = useRowOpener(() => document.getElementById("usage-search"));
  const close = () => {
    setSelected(null);
    if (large) opener.restore();
  };
  const tz = me.tenant?.timezone;
  const list = useWarehouseQuery<Usage[]>("/usages", {
    materialId: materialId || undefined,
    locationId: locationId || undefined,
    from: from || undefined,
    to: to || undefined,
    q: q || undefined,
    includeReversed: reversed || undefined,
    after: cursor.after,
    limit: PAGE_SIZE,
  });

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    cursor.reset();
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };
  const material = refs.materials.get(materialId);
  const filtered = !!(materialId || locationId || from || to || q || reversed);
  const cols = 6 + (material ? 1 : 0) + (reversed ? 1 : 0);

  const panel = selected && <UsagePanel usage={selected} onClose={close} onReversed={setSelected} />;

  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1">
        <PageHeader title="Usage" description="What each job order used, by crew." />
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="usage-search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setFilter("q", e.target.value.trim());
              }}
              placeholder="Search JO or serial…"
              className="h-10 bg-background pl-9"
              aria-label="Search by JO number or serial number"
            />
          </div>
          <MaterialLocationFilters materialId={materialId} locationId={locationId} onMaterial={(v) => setFilter("materialId", v)} onLocation={(v) => setFilter("locationId", v)} />
          <DatePicker label="From date" placeholder="From" value={from} max={to || undefined} onChange={(v) => setFilter("from", v)} clearable className="h-10 bg-background" />
          <DatePicker label="To date" placeholder="To" value={to} min={from || undefined} onChange={(v) => setFilter("to", v)} clearable className="h-10 bg-background" />
          <Label className="flex items-center gap-2 text-sm font-normal">
            <Checkbox checked={reversed} onCheckedChange={(v) => setFilter("reversed", v === true ? "1" : "")} /> Show reversed
          </Label>
        </div>
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <>
            <Card className="overflow-hidden p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Date</TableHead>
                    <TableHead>Job order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="hidden md:table-cell">Crew</TableHead>
                    <TableHead>Used</TableHead>
                    {material && <TableHead>{material.code}</TableHead>}
                    <TableHead className="hidden md:table-cell">Encoded by</TableHead>
                    {reversed && <TableHead className="hidden pr-4 md:table-cell">Status</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.isPending &&
                    Array.from({ length: 5 }, (_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={cols} className="pl-4">
                          <Skeleton className="h-8 w-full" />
                        </TableCell>
                      </TableRow>
                    ))}
                  {list.data?.map((u) => {
                    const on = selected?.id === u.id;
                    const materials = materialCount(u);
                    const serials = serialCount(u);
                    const picked = u.lines.filter((l) => l.type === "USAGE" && material && l.material.code === material.code);
                    const numbers = picked.map((l) => l.serial?.serialNo ?? l.reel?.reelNo).filter(Boolean);
                    return (
                      <TableRow key={u.id} data-state={on ? "selected" : undefined} aria-current={on ? "true" : undefined} className="cursor-pointer" onClick={(e) => {
                        opener.remember(e.currentTarget);
                        setSelected(u);
                      }}>
                        <TableCell className="pl-4 whitespace-nowrap">
                          <button type="button" onClick={() => setSelected(u)} className="rounded-sm text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                            {dateTime(u.createdAt, tz)}
                          </button>
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenJo(u.jobOrder.id);
                            }}
                            className="rounded-sm text-left font-medium underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                          >
                            {u.jobOrder.joNumber}
                          </button>
                          <div className="text-xs text-muted-foreground">{JOB_ORDER_TYPE_LABEL[u.jobOrder.type]}</div>
                        </TableCell>
                        <TableCell>
                          {fullName(u.jobOrder.customer)}
                          <div className="text-xs text-muted-foreground">{u.jobOrder.customer.accountNumber ?? "—"}</div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">{u.location.name}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {plural(materials, "material")}
                          {serials > 0 && ` · ${plural(serials, "serial")}`}
                        </TableCell>
                        {material && (
                          <TableCell className="whitespace-nowrap">
                            {picked.length ? (
                              <>
                                <span className="tabular-nums">
                                  <Qty n={picked.reduce((s, l) => s + Math.abs(l.quantity), 0)} unit={picked[0].material.unit.name} />
                                </span>
                                {numbers.length > 0 && <div className="font-mono text-[13px] text-muted-foreground">{numbers.join(", ")}</div>}
                              </>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        <TableCell className="hidden md:table-cell">{fullName(u.createdBy)}</TableCell>
                        {reversed && <TableCell className="hidden pr-4 md:table-cell">{u.reversedAt && <StatusBadge tone="neutral">Reversed</StatusBadge>}</TableCell>}
                      </TableRow>
                    );
                  })}
                  {list.data?.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                        {filtered ? "No usage matches these filters." : "No usage recorded yet."}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Card>
            <CursorPager cursor={cursor} rows={list.data} />
          </>
        )}
      </div>

      {large ? (
        panel && <aside className="w-90 shrink-0">{panel}</aside>
      ) : (
        <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
          <SheetContent
            showCloseButton={false}
            className="overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
            onCloseAutoFocus={(e) => {
              if (opener.restore()) e.preventDefault();
            }}
          >
            <SheetTitle className="sr-only">Usage</SheetTitle>
            {panel}
          </SheetContent>
        </Sheet>
      )}
      <JobOrderSheet id={openJo} onClose={() => setOpenJo(null)} />
    </div>
  );
}

function UsagePanel({ usage: u, onClose, onReversed }: { usage: Usage; onClose: () => void; onReversed: (u: Usage) => void }) {
  const me = useMe();
  const heading = useRef<HTMLHeadingElement>(null);
  const large = useIsLarge();
  const tz = me.tenant?.timezone;
  // The aside keeps its place on large screens: move focus into it when a usage is picked.
  useEffect(() => {
    if (large) heading.current?.focus();
  }, [large, u.id]);

  return (
    <Card className="gap-0 p-0 lg:sticky lg:top-8">
      <div className="flex items-start gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h2 ref={heading} tabIndex={-1} className="truncate text-lg font-semibold outline-none">{u.jobOrder.joNumber}</h2>
          <div className="truncate text-sm text-muted-foreground">
            {JOB_ORDER_TYPE_LABEL[u.jobOrder.type]} · {fullName(u.jobOrder.customer)}
          </div>
          {u.reversedAt && (
            <div className="mt-1">
              <StatusBadge tone="neutral">Reversed</StatusBadge>
            </div>
          )}
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>
      <Section title="Lines">
        <ul className="space-y-2.5 text-sm">
          {u.lines.map((l) =>
            l.type === "PULL_OUT" ? (
              <li key={l.id} className="text-muted-foreground">
                Replaced <span className="font-mono text-[13px]">{l.serial?.serialNo ?? "—"}</span>, returned as defective
              </li>
            ) : (
              <li key={l.id} className="flex justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-medium">{l.material.code}</div>
                  {(l.serial || l.reel) && <div className="truncate font-mono text-[13px] text-muted-foreground">{l.serial?.serialNo ?? l.reel?.reelNo}</div>}
                </div>
                <div className="shrink-0 font-medium tabular-nums">
                  <Qty n={Math.abs(l.quantity)} unit={l.material.unit.name} />
                </div>
              </li>
            ),
          )}
        </ul>
      </Section>
      <Section title="Details">
        <dl className="space-y-2.5 text-sm">
          <Row label="Crew">{u.location.name}</Row>
          <Row label="Remarks">{u.remarks || "—"}</Row>
          <Row label="Encoded by">
            {fullName(u.createdBy)}
            <div className="text-xs text-muted-foreground">{dateTime(u.createdAt, tz)}</div>
          </Row>
        </dl>
        {u.reversedAt && (
          <p className="mt-3 text-sm">
            Reversed by {u.reversedBy ? fullName(u.reversedBy) : "—"} on {dateTime(u.reversedAt, tz)}
            {u.reversalReason && `: ${u.reversalReason}`}
          </p>
        )}
      </Section>
      {!u.reversedAt && can(me, "USAGE", "U") && (
        <div className="border-t px-5 py-4">
          <UndoUsageDialog usage={u} focusAfterSuccess={heading} onReversed={onReversed}>
            <Button variant="outline" className="w-full text-destructive hover:text-destructive">Undo usage</Button>
          </UndoUsageDialog>
        </div>
      )}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t px-5 py-4">
      <h2 className={`${panelLabel} mb-3`}>{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}
