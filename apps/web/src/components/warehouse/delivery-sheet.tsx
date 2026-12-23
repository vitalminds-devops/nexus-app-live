"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/status-badge";
import { LoadError } from "@/components/warehouse/list-parts";
import { ReverseDeliveryDialog } from "@/components/warehouse/reverse-delivery";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { date, dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type DeliveryDetail } from "@/lib/warehouse";

const SECTION = "mb-3 text-[13px] font-semibold tracking-[0.04em] text-muted-foreground uppercase";
/** Hint for the picker only; the API checks the bytes (files/sniff.ts DOCUMENTS) and its message is shown on refusal. */
const ACCEPT = ".jpg,.jpeg,.png,.pdf,.xlsx,.xls,.docx,.csv";

/** One delivery: its header, the lines it posted, and its documents. Deliveries are never edited. */
export function DeliverySheet({ id, onClose, returnFocus }: { id: string | null; onClose: () => void; returnFocus?: () => boolean }) {
  const me = useMe();
  const refs = useRefs();
  const qc = useQueryClient();
  const tz = me.tenant?.timezone;
  const path = `/deliveries/${id}`;
  const detail = useWarehouseQuery<DeliveryDetail>(path, undefined, !!id);
  const d = detail.data;
  const input = useRef<HTMLInputElement>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const documents = useRef<HTMLHeadingElement>(null);
  // Back to the file's Remove button on Cancel; once the file is gone, to the Documents heading.
  const confirmFocus = useReturnFocus(() => documents.current);
  const removing = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const refresh = () => void qc.invalidateQueries({ queryKey: [path] });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.set("file", file);
      return api("POST", `${path}/files`, body);
    },
    onSuccess: () => {
      toast.success("File uploaded");
      refresh();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Upload failed"),
  });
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
  const confirming = d?.files.find((f) => f.id === confirmId);

  const unitOf = (materialId: string) => refs.units.get(refs.materials.get(materialId)?.unitId ?? "")?.name ?? "";
  const details: [string, string][] = d
    ? [
        ["Delivery date", date(d.deliveryDate, "UTC")], // a calendar day, stored at UTC midnight
        ["Location", d.location.name],
        ["MRF no.", d.mrfNumber ?? "—"],
        ["Shipping no.", d.shippingNumber ?? "—"],
        ["Remarks", d.remarks ?? "—"],
        ["Recorded", dateTime(d.createdAt, tz)],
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
          <SheetTitle ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none">{d ? (d.mrfNumber ? `MRF ${d.mrfNumber}` : "Delivery") : "Delivery"}</SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            {d ? `${date(d.deliveryDate, "UTC")} · ${d.location.name}` : detail.isError ? "Could not load" : "Loading…"}
            {d?.reversal && <StatusBadge tone="danger">Reversed</StatusBadge>}
          </SheetDescription>
        </SheetHeader>

        {detail.isError ? (
          <div className="p-5">
            <LoadError error={detail.error} onRetry={() => void detail.refetch()} />
          </div>
        ) : !d ? (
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
              <p className="mt-3 text-sm text-muted-foreground">A delivery can&apos;t be edited. If it was entered wrongly, reverse it; a transfer or an adjustment corrects the rest.</p>
              {can(me, "WAREHOUSE", "U") && !d.reversal && (
                <ReverseDeliveryDialog delivery={d} focusAfterSuccess={heading}>
                  <Button variant="outline" className="mt-3">
                    Reverse delivery
                  </Button>
                </ReverseDeliveryDialog>
              )}
            </section>

            {d.reversal && (
              <section>
                <h3 className={SECTION}>Reversal</h3>
                <dl className="divide-y text-sm">
                  {(
                    [
                      ["Reason", d.reversal.reason],
                      ["Reversed by", fullName(d.reversal.createdBy)],
                      ["Reversed on", dateTime(d.reversal.createdAt, tz)],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="text-right font-medium break-words">{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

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
                    {d.movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="pl-3">
                          <div className="font-medium">{m.material.code}</div>
                          <div className="max-w-48 truncate text-xs text-muted-foreground">{m.material.description}</div>
                        </TableCell>
                        <TableCell className="font-mono text-[13px]">{m.serial?.serialNo ?? m.reel?.reelNo ?? "—"}</TableCell>
                        <TableCell className="pr-3 text-right tabular-nums">
                          {m.quantity} <span className="text-muted-foreground">{m.reelId ? "m" : unitOf(m.materialId)}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 ref={documents} tabIndex={-1} className={`${SECTION} mb-0 outline-none`}>
                  Documents
                </h3>
                {can(me, "WAREHOUSE", "C") && (
                  <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
                    <Upload /> {upload.isPending ? "Uploading…" : "Upload"}
                  </Button>
                )}
              </div>
              <input
                ref={input}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) upload.mutate(file);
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
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`Download ${f.originalName}`}
                          onClick={() => downloadFile(`${path}/files/${f.id}`, f.originalName).catch(() => toast.error("Download failed"))}
                        >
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
            </section>
          </div>
        )}
      </SheetContent>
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
    </Sheet>
  );
}
