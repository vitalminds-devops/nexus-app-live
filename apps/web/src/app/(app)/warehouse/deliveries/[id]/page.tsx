"use client";

import { MATERIAL_KIND_LABEL } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Boxes, Download, FileText, Layers, Trash2, Undo2, Upload, Warehouse } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip } from "@/components/kpi-strip";
import { StatusGlyph } from "@/components/status-glyph";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollableTable } from "@/components/scrollable-table";
import { DELIVERY_ACCEPT, useDeliveryUpload } from "@/components/warehouse/delivery-upload";
import { History, PageTabs } from "@/components/warehouse/detail-parts";
import { LoadError } from "@/components/warehouse/list-parts";
import { ReverseDeliveryDialog } from "@/components/warehouse/reverse-delivery";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { date, dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type DeliveryDetail } from "@/lib/warehouse";

/** One delivery as a page (spec: DeliveryDetail). Deliveries are never edited; `?list=` carries the list's filters for the breadcrumb. */
export default function DeliveryPage() {
  return (
    <Suspense>
      <DeliveryView />
    </Suspense>
  );
}

function DeliveryView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const me = useMe();
  const refs = useRefs();
  const qc = useQueryClient();
  const tz = me.tenant?.timezone;
  const path = `/deliveries/${id}`;
  const detail = useWarehouseQuery<DeliveryDetail>(path);
  const d = detail.data;
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const documents = useRef<HTMLHeadingElement>(null);
  const upload = useDeliveryUpload();
  const [reversing, setReversing] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  // Back to the file's Remove button on Cancel; once the file is gone, to the Documents heading.
  const confirmFocus = useReturnFocus(() => documents.current);
  const removing = useRef(false);
  const remove = useMutation({
    mutationFn: (fileId: string) => api("DELETE", `${path}/files/${fileId}`),
    // Close only once the list no longer has the file, so focus never lands on its stale Remove button.
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [path] });
      setConfirmId(null);
    },
    onSettled: () => {
      removing.current = false;
    },
  });

  if (detail.error instanceof ApiError && (detail.error.status === 404 || detail.error.status === 400)) return <AppRecovery title="Delivery not found" description="This delivery does not exist, or it is not in your scope. Check the address or go back to the list." />;
  if (detail.isError) return <LoadError error={detail.error} onRetry={() => void detail.refetch()} />;
  if (!d) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-48 w-full" /></div>;

  const confirming = d.files.find((f) => f.id === confirmId);
  const unitOf = (materialId: string) => refs.units.get(refs.materials.get(materialId)?.unitId ?? "")?.name ?? "";
  const canUpload = can(me, "WAREHOUSE", "C");
  const canReverse = can(me, "WAREHOUSE", "U") && !d.reversal;
  const day = date(d.deliveryDate, "UTC"); // a calendar day, stored at UTC midnight
  const title = `${day} · ${d.location.name}`;
  const materials = new Map(d.movements.map((m) => [m.materialId, m.material]));

  const history = [
    ...(d.reversal ? [{ title: "Reversed", meta: `${fullName(d.reversal.createdBy)} · ${dateTime(d.reversal.createdAt, tz)} · ${d.reversal.reason}` }] : []),
    { title: `Delivery received into ${d.location.name}`, meta: dateTime(d.createdAt, tz) },
  ];

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Deliveries", href: `/warehouse/deliveries${list ? `?${list}` : ""}` }, { label: title }]}
        title={title}
        status={d.reversal ? <StatusGlyph shape="return" tone="danger">Reversed</StatusGlyph> : <StatusGlyph shape="check" tone="success">Received</StatusGlyph>}
        meta={[`MRF ${d.mrfNumber ?? "—"}`, `Shipping ${d.shippingNumber ?? "—"}`]}
        actions={
          canReverse && (
            <Button variant="outline" className="rounded-full text-destructive" onClick={() => setReversing(true)}>
              <Undo2 /> Reverse delivery
            </Button>
          )
        }
      />
      <div ref={heading} tabIndex={-1} className="outline-none">
        {d.reversal && (
          <Alert role="note" className="mb-4">
            <Undo2 />
            <AlertDescription>
              <span className="font-semibold text-foreground">This delivery was reversed.</span> Reversed by {fullName(d.reversal.createdBy)} on {dateTime(d.reversal.createdAt, tz)}. Reason: {d.reversal.reason}. Its stock was taken back out.
            </AlertDescription>
          </Alert>
        )}
        <KpiStrip
          items={[
            { icon: Boxes, label: "Materials", value: materials.size, note: "Different materials" },
            { icon: Layers, label: "Lines", value: d.movements.length, note: "Serials, reels and quantities" },
            { icon: Warehouse, label: "Location", value: d.location.name, note: "Where it was received" },
            { icon: FileText, label: "Documents", value: d.files.length, note: "Attached files" },
          ]}
        />
      </div>
      <p className="mb-4 text-sm text-muted-foreground">A delivery can&apos;t be edited. If it was entered wrongly, reverse it; a transfer or an adjustment corrects the rest.</p>
      <PageTabs
        label="Delivery sections"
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
                    {d.movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="pl-4">
                          <span className="font-medium">{m.material.code}</span> <span className="text-muted-foreground">{m.material.description}</span>
                        </TableCell>
                        <TableCell>{refs.materials.get(m.materialId) ? MATERIAL_KIND_LABEL[refs.materials.get(m.materialId)!.kind] : "—"}</TableCell>
                        <TableCell className="font-mono text-[13px]">{m.serial?.serialNo ?? m.reel?.reelNo ?? "—"}</TableCell>
                        <TableCell className="pr-4 text-right tabular-nums">
                          {m.quantity} <span className="text-muted-foreground">{m.reelId ? "m" : unitOf(m.materialId)}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </ScrollableTable>
              </Card>
            ),
          },
          {
            value: "docs",
            label: "Documents",
            content: (
              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 ref={documents} tabIndex={-1} className="text-[15px] font-semibold outline-none">Documents</h2>
                  {canUpload && (
                    <Button variant="outline" className="rounded-full" onClick={() => input.current?.click()} disabled={upload.isPending}>
                      <Upload /> {upload.isPending ? "Uploading…" : "Upload"}
                    </Button>
                  )}
                </div>
                <input
                  ref={input}
                  type="file"
                  accept={DELIVERY_ACCEPT}
                  className="hidden"
                  aria-hidden
                  tabIndex={-1}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) upload.mutate({ id, file });
                    e.target.value = "";
                  }}
                />
                {d.files.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No documents attached.</p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {d.files.map((f) => (
                      <li key={f.id} className="flex items-center gap-2 p-3 text-sm">
                        <span className="min-w-0 flex-1 truncate">{f.originalName}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{date(f.createdAt, tz)}</span>
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`Download ${f.originalName}`} onClick={() => downloadFile(`${path}/files/${f.id}`, f.originalName).catch(() => toast.error("Download failed"))}>
                          <Download />
                        </Button>
                        {can(me, "WAREHOUSE", "U") && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={`Remove ${f.originalName}`}
                            onClick={() => {
                              remove.reset();
                              setConfirmId(f.id);
                            }}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ),
          },
          { value: "history", label: "History", content: <History items={history} /> },
        ]}
      />
      <ReverseDeliveryDialog delivery={d} focusAfterSuccess={heading} open={reversing} onOpenChange={setReversing} />
      <AlertDialog
        open={!!confirming}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setConfirmId(null);
        }}
      >
        <AlertDialogContent {...confirmFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {confirming?.originalName}?</AlertDialogTitle>
            <AlertDialogDescription>The document is removed from this delivery. The delivery and its stock stay as they are.</AlertDialogDescription>
          </AlertDialogHeader>
          {remove.isError && (
            <Alert variant="destructive">
              <AlertDescription>{remove.error instanceof ApiError ? remove.error.message : "Could not remove the file."}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (!confirming || removing.current) return;
                removing.current = true;
                remove.mutate(confirming.id);
              }}
            >
              Remove
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
