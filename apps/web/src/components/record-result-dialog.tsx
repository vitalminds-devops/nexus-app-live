"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { describeMove } from "@/components/job-order-moves";
import { TransitionDialog } from "@/components/transition-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import type { AllowedTransition, JobOrderDetail } from "@/lib/types";

/**
 * Record result on a dispatched visit: the outcomes the server allows for this user, then the same move dialog the Job orders page uses.
 * Both reads happen here because a board row carries neither the open dispatch nor the allowed moves.
 */
export function RecordResultDialog({ jobOrderId, joNumber, onClose, fallbackFocus }: { jobOrderId: string; joNumber: string; onClose: () => void; fallbackFocus?: () => HTMLElement | null | undefined }) {
  const returnFocus = useReturnFocus(fallbackFocus);
  const [chosen, setChosen] = useState<string>("");
  const [move, setMove] = useState<AllowedTransition | null>(null);
  const jo = useQuery({ queryKey: ["job-order", jobOrderId], queryFn: () => api<JobOrderDetail>("GET", `/job-orders/${jobOrderId}`) });
  const moves = useQuery({ queryKey: ["transitions", jobOrderId, jo.data?.status], queryFn: () => api<AllowedTransition[]>("GET", `/job-orders/${jobOrderId}/transitions`), enabled: jo.isSuccess });
  const failed = jo.error ?? moves.error;

  if (move && jo.data) return <TransitionDialog jo={jo.data} transition={move} onClose={onClose} fallbackFocus={fallbackFocus} />;
  const options = (moves.data ?? []).map((t) => ({ t, ...describeMove(jo.data!.status, t.to) }));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent {...returnFocus}>
        <DialogHeader>
          <DialogTitle>Record result</DialogTitle>
          <DialogDescription>{joNumber}: how did the visit end?</DialogDescription>
        </DialogHeader>
        {failed && <Alert variant="destructive"><AlertDescription>{failed.message}<Button type="button" variant="outline" size="sm" className="ml-3" onClick={() => void (jo.isError ? jo.refetch() : moves.refetch())}>Retry</Button></AlertDescription></Alert>}
        {!failed && !moves.data && <Skeleton className="h-24 w-full" />}
        {moves.data?.length === 0 && <p className="text-sm text-muted-foreground">No outcomes for your role.</p>}
        {options.length > 0 && (
          <RadioGroup aria-label="Outcome" value={chosen} onValueChange={setChosen}>
            {options.map((o) => (
              <div key={o.t.to} className="flex items-center gap-2">
                <RadioGroupItem id={`outcome-${o.t.to}`} value={o.t.to} />
                <Label htmlFor={`outcome-${o.t.to}`}>{o.label}</Label>
              </div>
            ))}
          </RadioGroup>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!chosen} onClick={() => setMove(moves.data?.find((t) => t.to === chosen) ?? null)}>Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
