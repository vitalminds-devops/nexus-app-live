"use client";

import { MOVEMENT_TYPE_LABEL } from "@nexus/shared";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdjustDialog } from "@/components/warehouse/adjust-dialog";
import { LoadError, MaterialLocationFilters, Qty } from "@/components/warehouse/list-parts";
import { dateTime } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Movement } from "@/lib/warehouse";

export default function MovementsPage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <Movements />
    </Suspense>
  );
}

function Movements() {
  const me = useMe();
  const refs = useRefs();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const materialId = params.get("materialId") ?? "";
  const locationId = params.get("locationId") ?? "";
  const cursor = useCursor();
  const [adjusting, setAdjusting] = useState(false);
  const list = useWarehouseQuery<Movement[]>("/stock/movements", { materialId: materialId || undefined, locationId: locationId || undefined, after: cursor.after, limit: PAGE_SIZE });
  const tz = me.tenant?.timezone;

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    cursor.reset();
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };
  const unitOf = (id: string) => refs.units.get(refs.materials.get(id)?.unitId ?? "")?.name ?? "";

  return (
    <div>
      <PageHeader
        title="Movements"
        description="Every change to stock, newest first."
        actions={
          can(me, "WAREHOUSE", "U") && (
            <Button variant="outline" onClick={() => setAdjusting(true)}>
              Adjust stock
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <MaterialLocationFilters materialId={materialId} locationId={locationId} onMaterial={(v) => setFilter("materialId", v)} onLocation={(v) => setFilter("locationId", v)} />
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[860px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Material</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>Serial / reel</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="pr-4">By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending &&
                  Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={8} className="pl-4">
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {list.data?.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="pl-4 whitespace-nowrap">{dateTime(m.createdAt, tz)}</TableCell>
                    <TableCell>
                      <StatusBadge tone="neutral">{MOVEMENT_TYPE_LABEL[m.type]}</StatusBadge>
                    </TableCell>
                    <TableCell>{refs.materials.get(m.materialId)?.code ?? "—"}</TableCell>
                    <TableCell>{refs.locations.get(m.locationId)?.name ?? "—"}</TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      <Qty n={m.quantity} unit={unitOf(m.materialId)} signed />
                    </TableCell>
                    <TableCell className={m.serial || m.reel ? "font-mono text-[13px]" : undefined}>{m.serial?.serialNo ?? m.reel?.reelNo ?? "—"}</TableCell>
                    <TableCell>
                      {m.sourceType === "DELIVERY" ? (
                        <Link href={`/warehouse/deliveries?open=${m.sourceId}`} className="font-medium underline-offset-4 hover:underline">
                          Delivery
                        </Link>
                      ) : m.sourceType === "TRANSFER" ? (
                        <Link href={`/warehouse/transfers?open=${m.sourceId}`} className="font-medium underline-offset-4 hover:underline">
                          Transfer
                        </Link>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="pr-4">{`${m.createdBy.firstName} ${m.createdBy.lastName}`}</TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                      {materialId || locationId ? "No movements match these filters." : "No movements yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
      <AdjustDialog open={adjusting} onOpenChange={setAdjusting} materialId={refs.materials.get(materialId)?.kind === "BULK" ? materialId : undefined} locationId={locationId || undefined} />
    </div>
  );
}
