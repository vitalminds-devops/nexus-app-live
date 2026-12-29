"use client";

import { MATERIAL_KIND_LABEL } from "@nexus/shared";
import { ArrowLeftRight, Boxes, MapPin, Warehouse } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip } from "@/components/kpi-strip";
import { ScrollableTable } from "@/components/scrollable-table";
import { StatusGlyph } from "@/components/status-glyph";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { History, PageTabs } from "@/components/warehouse/detail-parts";
import { LoadError } from "@/components/warehouse/list-parts";
import { ApiError } from "@/lib/api";
import { dateTime, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type TransferDetail } from "@/lib/warehouse";

/** One transfer as a page (spec: TransferDetail). Transfers are never edited, so there are no page actions. */
export default function TransferPage() {
  return (
    <Suspense>
      <TransferView />
    </Suspense>
  );
}

function TransferView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const me = useMe();
  const refs = useRefs();
  const tz = me.tenant?.timezone;
  const detail = useWarehouseQuery<TransferDetail>(`/transfers/${id}`);
  const t = detail.data;

  if (detail.error instanceof ApiError && (detail.error.status === 404 || detail.error.status === 400)) return <AppRecovery title="Transfer not found" description="This transfer does not exist, or it is not in your scope. Check the address or go back to the list." />;
  if (detail.isError) return <LoadError error={detail.error} onRetry={() => void detail.refetch()} />;
  if (!t) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-48 w-full" /></div>;

  const unitOf = (materialId: string) => refs.units.get(refs.materials.get(materialId)?.unitId ?? "")?.name ?? "";
  const title = `${dateTime(t.createdAt, tz)} · ${t.fromLocation.name} to ${t.toLocation.name}`;
  const serials = t.lines.filter((l) => l.serial);

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Transfers", href: `/warehouse/transfers${list ? `?${list}` : ""}` }, { label: title }]}
        title={title}
        status={<StatusGlyph shape="check" tone="success">Completed</StatusGlyph>}
        meta={[`From ${t.fromLocation.name}`, `To ${t.toLocation.name}`]}
      />
      <KpiStrip
        items={[
          { icon: Boxes, label: "Materials", value: new Set(t.lines.map((l) => l.materialId)).size, note: "Different materials" },
          { icon: ArrowLeftRight, label: "Lines", value: t.lines.length, note: "Serials, reels and quantities" },
          { icon: Warehouse, label: "From", value: t.fromLocation.name, note: "Where it left" },
          { icon: MapPin, label: "To", value: t.toLocation.name, note: "Where it arrived" },
        ]}
      />
      <p className="mb-4 text-sm text-muted-foreground">Transfers can&apos;t be edited. Correct a mistake with a transfer back.</p>
      <PageTabs
        label="Transfer sections"
        tabs={[
          {
            value: "items",
            label: "Items",
            content: (
              <Card className="overflow-hidden p-0">
                <ScrollableTable label="Items table" className="min-w-[560px]">
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="h-10 pl-4">Material</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Serial / reel no.</TableHead>
                      <TableHead className="pr-4 text-right">Quantity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {t.lines.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="pl-4">
                          <span className="font-medium">{l.material.code}</span> <span className="text-muted-foreground">{l.material.description}</span>
                        </TableCell>
                        <TableCell>{refs.materials.get(l.materialId) ? MATERIAL_KIND_LABEL[refs.materials.get(l.materialId)!.kind] : "—"}</TableCell>
                        <TableCell className="font-mono text-[13px]">{l.serial?.serialNo ?? l.reel?.reelNo ?? "—"}</TableCell>
                        <TableCell className="pr-4 text-right tabular-nums">
                          {l.quantity} <span className="text-muted-foreground">{l.reel ? "m" : unitOf(l.materialId)}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </ScrollableTable>
              </Card>
            ),
          },
          {
            value: "serials",
            label: "Serials",
            content: (
              <Card className="overflow-hidden p-0">
                <ScrollableTable label="Serials table" className="min-w-[480px]">
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="h-10 pl-4">Serial no.</TableHead>
                      <TableHead>MAC address</TableHead>
                      <TableHead className="pr-4">Material</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {serials.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="pl-4 font-mono text-[13px]">{l.serial!.serialNo}</TableCell>
                        <TableCell className="font-mono text-[13px] text-muted-foreground">{l.serial!.macAddress ?? "—"}</TableCell>
                        <TableCell className="pr-4">{l.material.code}</TableCell>
                      </TableRow>
                    ))}
                    {serials.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">No serialized units on this transfer.</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </ScrollableTable>
              </Card>
            ),
          },
          {
            value: "history",
            label: "History",
            content: <History items={[{ title: `Moved from ${t.fromLocation.name} to ${t.toLocation.name}`, meta: [fullName(t.createdBy), dateTime(t.createdAt, tz), t.remarks].filter(Boolean).join(" · ") }]} />,
          },
        ]}
      />
    </>
  );
}
