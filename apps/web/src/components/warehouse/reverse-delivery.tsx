"use client";

import { REVERSAL_BLOCK_REASON_LABEL } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { blockers } from "@/lib/warehouse";

/** Every read a delivery reversal changes. */
const READS = ["/deliveries", "/stock/summary", "/stock/balances", "/stock/movements", "/serials", "/reels", "/dashboards/warehouse"];

/** With `children` it brings its own trigger; with `open` / `onOpenChange` a row menu or page action drives it. */
export function ReverseDeliveryDialog({ delivery: d, children, focusAfterSuccess, open: controlled, onOpenChange }: {
  delivery: { id: string };
  children?: ReactElement;
  focusAfterSuccess: RefObject<HTMLElement | null>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const [reason, setReason] = useState("");
  const text = useRef<HTMLParagraphElement>(null);
  const reversed = useRef(false);
  const saving = useRef(false);
  const trimmed = reason.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= 500;

  const reverse = useMutation({
    mutationFn: () => api("POST", `/deliveries/${d.id}/reversal`, { reason: trimmed }),
    onSuccess: async () => {
      reversed.current = true;
      for (const key of READS) void qc.invalidateQueries({ queryKey: [key] });
      // Close once the sheet shows the reversal, so focus lands on its heading rather than a stale button.
      await qc.invalidateQueries({ queryKey: [`/deliveries/${d.id}`] });
      toast.success("Delivery reversed. Its stock has been taken out.");
      setOpen(false);
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  const blocking = blockers(reverse.error);
  // Opened from outside (a menu item): start clean, as the trigger path does.
  useEffect(() => {
    if (!open) return;
    reversed.current = false;
    setReason("");
    reverse.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset() is stable; only the opening matters
  }, [open]);

  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => {
      if (reverse.isPending) return;
      setOpen(nextOpen);
    }}>
      {children && <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>}
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          text.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!reversed.current) return;
          event.preventDefault();
          focusAfterSuccess.current?.focus();
        }}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || saving.current) return;
            saving.current = true;
            reverse.mutate();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Reverse delivery</AlertDialogTitle>
            <AlertDialogDescription ref={text} tabIndex={-1} className="outline-none">
              Take the serials, reels and quantities this delivery added out of stock. The delivery stays on record as reversed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reverse-delivery-reason">Reason</Label>
            <Textarea id="reverse-delivery-reason" rows={3} aria-required aria-describedby={valid ? undefined : "reverse-delivery-hint"} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={trimmed.length > 500 || undefined} />
            {trimmed.length > 500 ? (
              <p id="reverse-delivery-hint" className="text-xs text-destructive">Keep the reason to 500 characters or fewer ({trimmed.length}).</p>
            ) : (
              !trimmed && <p id="reverse-delivery-hint" className="text-xs text-muted-foreground">A reason is required.</p>
            )}
          </div>
          {reverse.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                <p>{reverse.error instanceof ApiError ? reverse.error.message : "Could not reverse the delivery."}</p>
                {blocking.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {blocking.map((b) => (
                      <li key={b.movementId}>
                        <span className="font-mono text-[13px]">{b.value ?? b.materialCode}</span>: {REVERSAL_BLOCK_REASON_LABEL[b.reason]}
                      </li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reverse.isPending}>Cancel</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={!valid || reverse.isPending}>
              Reverse delivery
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
