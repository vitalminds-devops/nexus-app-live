"use client";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/warehouse/list-parts";
import { dateTime, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type TransferDetail } from "@/lib/warehouse";

const SECTION = "mb-3 text-[13px] font-semibold tracking-[0.04em] text-muted-foreground uppercase";

/** One transfer: its header and the lines it moved. Transfers are never edited. */
export function TransferSheet({ id, onClose, returnFocus }: { id: string | null; onClose: () => void; returnFocus?: () => boolean }) {
  const me = useMe();
  const refs = useRefs();
  const tz = me.tenant?.timezone;
  const detail = useWarehouseQuery<TransferDetail>(`/transfers/${id}`, undefined, !!id);
  const t = detail.data;
  const unitOf = (materialId: string) => refs.units.get(refs.materials.get(materialId)?.unitId ?? "")?.name ?? "";
  const details: [string, string][] = t
    ? [
        ["From", t.fromLocation.name],
        ["To", t.toLocation.name],
        ["Remarks", t.remarks || "—"],
        ["Recorded", dateTime(t.createdAt, tz)],
        ["Created by", fullName(t.createdBy)],
      ]
    : [];

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className="gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        onCloseAutoFocus={(e) => {
          if (returnFocus?.()) e.preventDefault();
        }}
      >
        <SheetHeader className="gap-1 border-b p-5 pr-12">
          <SheetTitle className="text-xl font-semibold tracking-tight">Transfer</SheetTitle>
          <SheetDescription>{t ? `${t.fromLocation.name} to ${t.toLocation.name} · ${dateTime(t.createdAt, tz)}` : detail.isError ? "Could not load" : "Loading…"}</SheetDescription>
        </SheetHeader>

        {detail.isError ? (
          <div className="p-5">
            <LoadError error={detail.error} onRetry={() => void detail.refetch()} />
          </div>
        ) : !t ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="space-y-8 p-5">
            <section>
              <dl className="divide-y text-sm">
                {details.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right font-medium break-words">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-muted-foreground">Transfers can&apos;t be edited. Correct a mistake with a transfer back.</p>
            </section>

            <section>
              <h3 className={SECTION}>Items</h3>
              <div className="overflow-hidden rounded-lg border">
                <Table className="text-sm">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-3">Material</TableHead>
                      <TableHead>Serial / reel no.</TableHead>
                      <TableHead className="pr-3 text-right">Quantity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {t.lines.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell className="pl-3">
                          <div className="font-medium">{l.material.code}</div>
                          <div className="max-w-48 truncate text-xs text-muted-foreground">{l.material.description}</div>
                        </TableCell>
                        <TableCell className="font-mono text-[13px]">{l.serial?.serialNo ?? l.reel?.reelNo ?? "—"}</TableCell>
                        <TableCell className="pr-3 text-right tabular-nums">
                          {l.quantity} <span className="text-muted-foreground">{l.reel ? "m" : unitOf(l.materialId)}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
