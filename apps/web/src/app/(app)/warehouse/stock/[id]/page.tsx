"use client";

import { LOCATION_TYPE_LABEL, MATERIAL_KIND_LABEL, MOVEMENT_TYPE_LABEL } from "@nexus/shared";
import { ArrowRight, Check, CircleAlert, Circle, Sigma, Truck, Warehouse } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdjustDialog } from "@/components/warehouse/adjust-dialog";
import { InlineError, Qty } from "@/components/warehouse/list-parts";
import { ApiError } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Balance, type Movement, type SummaryRow } from "@/lib/warehouse";

const TAB = "flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";

/** One material's stock as a page (spec: Stock, StockDetail). `?list=` carries the Stock list's filters for the breadcrumb. */
export default function StockDetailPage() {
  return (
    <Suspense>
      <StockDetail />
    </Suspense>
  );
}

function StockDetail() {
  const id = useParams<{ id: string }>().id.toLowerCase();
  const list = useSearchParams().get("list");
  const me = useMe();
  const refs = useRefs();
  const summary = useWarehouseQuery<SummaryRow[]>("/stock/summary");
  const [adjusting, setAdjusting] = useState(false);

  if (summary.error instanceof ApiError && (summary.error.status === 404 || summary.error.status === 400)) return <NotFound />;
  if (summary.isError) return <AppRecovery title="Could not load the material" description={summary.error.message} reload />;
  if (summary.isPending || refs.isPending) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;
  const m = summary.data.find((r) => r.materialId === id.toLowerCase());
  // The summary lists the caller's tenant's active materials: anything else (another tenant, inactive, unknown) has no page.
  if (!m) return <NotFound />;

  const material = refs.materials.get(id);
  const unit = refs.units.get(material?.unitId ?? "")?.name ?? "";
  const category = material?.categoryId ? refs.categories.get(material.categoryId)?.name : undefined;
  const serialized = m.kind === "SERIALIZED";
  const n = (v: number) => ({ value: v, unit });
  const kpis: KpiItem[] = serialized
    ? [
        { icon: Warehouse, label: "In warehouses", note: "Good, usable", ...n(m.usable.warehouse) },
        { icon: Truck, label: "With crews", note: "At crew locations", ...n(m.usable.crew) },
        { icon: Check, label: "Installed", note: "At customers", ...n(m.serials.installed) },
        { icon: CircleAlert, label: "Defective", note: "Marked defective", ...n(m.serials.defective) },
      ]
    : [
        { icon: Warehouse, label: "In warehouses", note: "Usable", ...n(m.usable.warehouse) },
        { icon: Truck, label: "With crews", note: "At crew locations", ...n(m.usable.crew) },
        { icon: Circle, label: "Other", note: "Other locations", ...n(m.usable.other) },
        { icon: Sigma, label: "Total", note: "Everywhere", ...n(m.usable.warehouse + m.usable.crew + m.usable.other) },
      ];

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Stock", href: `/warehouse${list ? `?${list}` : ""}` }, { label: m.code }]}
        title={m.code}
        mono
        meta={[m.description, MATERIAL_KIND_LABEL[m.kind], ...(category ? [category] : [])]}
        actions={
          <>
            {can(me, "WAREHOUSE", "C") && (
              <Button asChild className="rounded-full">
                <Link href="/warehouse/transfers/new">New transfer</Link>
              </Button>
            )}
            {can(me, "WAREHOUSE", "U") && (
              <Button variant="outline" className="rounded-full" onClick={() => setAdjusting(true)}>
                Adjust stock
              </Button>
            )}
            <Button asChild variant="outline" className="rounded-full">
              <Link href={`/warehouse/movements?materialId=${id}`}>
                <ArrowRight /> All movements
              </Link>
            </Button>
          </>
        }
      />
      <KpiStrip items={kpis} />
      <Card className="p-0">
        <Tabs defaultValue="overview" className="gap-0">
          <TabsList variant="line" aria-label="Material sections" className="group-data-horizontal/tabs:h-11 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-4 py-0 [scrollbar-width:none]">
            <TabsTrigger value="overview" className={TAB}>Overview</TabsTrigger>
            <TabsTrigger value="movements" className={TAB}>Movements</TabsTrigger>
            {serialized && <TabsTrigger value="serials" className={TAB}>Serials</TabsTrigger>}
          </TabsList>
          <TabsContent value="overview" className="p-6"><Overview m={m} unit={unit} /></TabsContent>
          <TabsContent value="movements" className="p-0"><Movements materialId={id} unit={unit} /></TabsContent>
          {serialized && (
            <TabsContent value="serials" className="p-6">
              <div className="flex flex-col items-center gap-3 py-6 text-center text-muted-foreground">
                <p className="max-w-md">The serials of this material (status, location, customer) open in Serials and reels with this material filtered.</p>
                <Button asChild variant="outline" className="rounded-full">
                  <Link href={`/warehouse/serials?materialId=${id}`}>Open Serials and reels</Link>
                </Button>
              </div>
            </TabsContent>
          )}
        </Tabs>
      </Card>
      {adjusting && <AdjustDialog open onOpenChange={(o) => !o && setAdjusting(false)} materialId={m.kind === "BULK" ? id : undefined} />}
    </>
  );
}

function NotFound() {
  return <AppRecovery title="Material not found" description="This material does not exist, or it is not in your scope. Check the address or go back to the list." />;
}

function Overview({ m, unit }: { m: SummaryRow; unit: string }) {
  const balances = useWarehouseQuery<Balance[]>("/stock/balances", { materialId: m.materialId });
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-[2_1_460px] overflow-hidden rounded-xl border">
        <h2 className="px-5 pt-4 pb-2 text-[15px] font-semibold">Balances by location</h2>
        {balances.isError ? (
          <div className="p-5"><InlineError error={balances.error} message="Could not load balances." onRetry={() => void balances.refetch()} /></div>
        ) : balances.isPending ? (
          <Skeleton className="m-5 h-16" />
        ) : balances.data.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No stock at any location.</p>
        ) : (
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="h-10 pl-5">Location</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="pr-5 text-right">Quantity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {balances.data.map((b) => (
                <TableRow key={b.locationId}>
                  <TableCell className="pl-5 font-medium">{b.location.name}</TableCell>
                  <TableCell className="text-muted-foreground">{LOCATION_TYPE_LABEL[b.location.type]}</TableCell>
                  <TableCell className="pr-5 text-right tabular-nums"><Qty n={b.quantity} unit={unit} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      {m.kind === "SERIALIZED" && (
        <div className="min-w-0 flex-[1_1_260px] rounded-xl border p-5">
          <h2 className="mb-3.5 text-[15px] font-semibold">Serialized units</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-3 text-sm">
            {([["Installed", m.serials.installed], ["Defective", m.serials.defective], ["Pulled out", m.serials.pulledOut]] as const).map(([k, v]) => (
              <div key={k} className="col-span-2 grid grid-cols-subgrid">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium tabular-nums">{v.toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function Movements({ materialId, unit }: { materialId: string; unit: string }) {
  const me = useMe();
  const refs = useRefs();
  const movements = useWarehouseQuery<Movement[]>("/stock/movements", { materialId, limit: 25 });
  if (movements.isError) return <div className="p-6"><InlineError error={movements.error} message="Could not load movements." onRetry={() => void movements.refetch()} /></div>;
  if (movements.isPending) return <Skeleton className="m-6 h-24" />;
  if (movements.data.length === 0) return <p className="p-6 text-sm text-muted-foreground">No movements yet.</p>;
  return (
    <Table>
      <TableHeader className="bg-muted/40">
        <TableRow>
          <TableHead className="h-10 pl-4">Movement</TableHead>
          <TableHead>Location</TableHead>
          <TableHead className="text-right">Quantity</TableHead>
          <TableHead className="pr-4">When</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {movements.data.map((v) => (
          <TableRow key={v.id}>
            <TableCell className="pl-4 font-medium">{MOVEMENT_TYPE_LABEL[v.type]}</TableCell>
            <TableCell className="text-muted-foreground">{refs.locations.get(v.locationId)?.name ?? "—"}</TableCell>
            <TableCell className="text-right tabular-nums"><Qty n={v.quantity} unit={unit} signed /></TableCell>
            <TableCell className="pr-4 whitespace-nowrap text-muted-foreground">{dateTime(v.createdAt, me.tenant?.timezone)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
