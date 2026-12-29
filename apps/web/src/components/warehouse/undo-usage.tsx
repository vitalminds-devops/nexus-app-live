"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactElement, type RefObject } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/session";
import type { Usage } from "@/lib/warehouse";

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const materialCount = (u: Usage) => new Set(u.lines.filter((l) => l.type === "USAGE").map((l) => l.material.code)).size;

/** Every read that a usage or its reversal changes. */
export function invalidateUsage(qc: ReturnType<typeof useQueryClient>, jobOrderId: string) {
  for (const path of ["/usages", "/stock/summary", "/stock/balances", "/stock/movements", "/serials", "/reels"]) void qc.invalidateQueries({ queryKey: [path] });
  void qc.invalidateQueries({ queryKey: ["job-order", jobOrderId] });
}

/** With `children` it brings its own trigger; with `open` / `onOpenChange` a row action or page button drives it. */
export function UndoUsageDialog({ usage: u, children, focusAfterSuccess, onReversed, open: controlled, onOpenChange }: {
  usage: Usage;
  children?: ReactElement;
  focusAfterSuccess: RefObject<HTMLElement | null>;
  onReversed?: (usage: Usage) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const me = useMe();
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

  const undo = useMutation({
    mutationFn: () => api<{ reversedAt: string; reversalReason: string | null }>("POST", `/job-orders/${u.jobOrder.id}/usage/reverse`, { reason: trimmed, usageId: u.id }),
    onSuccess: (r) => {
      reversed.current = true;
      invalidateUsage(qc, u.jobOrder.id);
      toast.success(`Usage undone. Items returned to ${u.location.name}.`);
      onReversed?.({ ...u, reversedAt: r.reversedAt, reversalReason: r.reversalReason, reversedBy: { firstName: me.firstName, lastName: me.lastName } });
      setOpen(false);
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  // Opened from outside (a menu item): start clean, as the trigger path does.
  useEffect(() => {
    if (!open) return;
    reversed.current = false;
    setReason("");
    undo.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset() is stable; only the opening matters
  }, [open]);

  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => {
      if (undo.isPending) return;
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
            undo.mutate();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Undo usage</AlertDialogTitle>
            <AlertDialogDescription ref={text} tabIndex={-1}>
              Return {plural(materialCount(u), "material")} to {u.location.name} and reopen {u.jobOrder.joNumber} for encoding?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="undo-reason">Reason</Label>
            <Textarea id="undo-reason" rows={3} aria-required aria-describedby={valid ? undefined : "undo-reason-hint"} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={trimmed.length > 500 || undefined} />
            {trimmed.length > 500 ? (
              <p id="undo-reason-hint" className="text-xs text-destructive">Keep the reason to 500 characters or fewer ({trimmed.length}).</p>
            ) : (
              !trimmed && <p id="undo-reason-hint" className="text-xs text-muted-foreground">A reason is required.</p>
            )}
          </div>
          {undo.isError && (
            <Alert variant="destructive">
              <AlertDescription>{undo.error instanceof ApiError ? undo.error.message : "Could not undo the usage."}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={undo.isPending}>Cancel</AlertDialogCancel>
            <Button key="confirm-undo" type="submit" variant="destructive" disabled={!valid || undo.isPending}>
              Undo usage
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
