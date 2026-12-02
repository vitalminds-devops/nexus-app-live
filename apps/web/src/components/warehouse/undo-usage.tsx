"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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

/** Undo a live usage with a required reason; the items go back where they came from. Render inside a DialogContent. */
export function UndoUsageForm({ usage: u, onDone, onReversed }: { usage: Usage; onDone: () => void; onReversed?: (u: Usage) => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const text = useRef<HTMLParagraphElement>(null);
  const trimmed = reason.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= 500;
  useEffect(() => text.current?.focus(), []);

  const undo = useMutation({
    mutationFn: () => api<{ reversedAt: string; reversalReason: string | null }>("POST", `/job-orders/${u.jobOrder.id}/usage/reverse`, { reason: trimmed, usageId: u.id }),
    onSuccess: (r) => {
      invalidateUsage(qc, u.jobOrder.id);
      toast.success(`Usage undone. Items returned to ${u.location.name}.`);
      onReversed?.({ ...u, reversedAt: r.reversedAt, reversalReason: r.reversalReason, reversedBy: { firstName: me.firstName, lastName: me.lastName } });
      onDone();
    },
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) undo.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Undo usage</DialogTitle>
      </DialogHeader>
      {/* Focus lands on the statement, not the destructive button (direction § 8). */}
      <p ref={text} tabIndex={-1} className="text-sm outline-none">
        Return {plural(materialCount(u), "material")} to {u.location.name} and reopen {u.jobOrder.joNumber} for encoding?
      </p>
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
        <p role="alert" className="text-sm text-destructive">
          {undo.error instanceof ApiError ? undo.error.message : "Could not undo the usage."}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button key="confirm-undo" type="submit" variant="destructive" disabled={!valid || undo.isPending}>
          Undo usage
        </Button>
      </DialogFooter>
    </form>
  );
}
