"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import type { Serial } from "@/lib/warehouse";

/** Fix a mistyped serial number or MAC. No stock moves; the API audits it and refuses a number a job order still copies. */
export function FixSerialDialog({ serial, open, onOpenChange }: { serial: Serial; open: boolean; onOpenChange: (open: boolean) => void }) {
  // Opened from a row menu, the dialog has no Trigger: focus goes back to the menu button that opened it.
  const returnFocus = useReturnFocus();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...returnFocus} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <FixForm serial={serial} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FixForm({ serial, onDone }: { serial: Serial; onDone: () => void }) {
  const qc = useQueryClient();
  const [serialNo, setSerialNo] = useState(serial.serialNo);
  const [mac, setMac] = useState(serial.macAddress ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Repeated submits before the next render must not send the fix twice.
  const saving = useRef(false);
  const confirmText = useRef<HTMLParagraphElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming) confirmText.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);

  const newNo = serialNo.trim();
  const newMac = mac.trim();
  const noChanged = newNo !== serial.serialNo;
  const macChanged = newMac !== (serial.macAddress ?? "");
  const valid = newNo.length >= 1 && newNo.length <= 100 && newMac.length <= 50 && (noChanged || macChanged) && reason.trim().length >= 1;

  const save = useMutation({
    mutationFn: () =>
      api("PATCH", `/serials/${serial.id}`, {
        ...(noChanged ? { serialNo: newNo } : {}),
        // An emptied field clears the MAC.
        ...(macChanged ? { macAddress: newMac || null } : {}),
        reason: reason.trim(),
      }),
    onSuccess: () => {
      toast.success("Serial fixed");
      for (const path of ["/serials", "/stock/movements"]) void qc.invalidateQueries({ queryKey: [path] });
      onDone();
    },
    onError: (e) => {
      setError(e instanceof ApiError ? e.message : "Could not fix the serial");
      setConfirming(false);
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    if (!confirming) setConfirming(true);
    else if (!saving.current) {
      saving.current = true;
      setError(null);
      save.mutate();
    }
  };

  const changes = [noChanged && `serial number from ${serial.serialNo} to ${newNo}`, macChanged && `MAC address from ${serial.macAddress ?? "none"} to ${newMac || "none"}`].filter(Boolean);

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Fix serial or MAC</DialogTitle>
        <DialogDescription>Correct a mistyped number. Stock does not change.</DialogDescription>
      </DialogHeader>
      {error && (
        <Alert ref={errorBox} tabIndex={-1} variant="destructive" className="outline-none">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {confirming ? (
        <p ref={confirmText} tabIndex={-1} className="text-sm outline-none">
          Change the {changes.join(" and the ")}?
        </p>
      ) : (
        <>
          <Field label="Serial number" htmlFor="fix-serial-no">
            <Input id="fix-serial-no" className="font-mono" maxLength={100} autoComplete="off" value={serialNo} onChange={(e) => setSerialNo(e.target.value)} />
          </Field>
          <Field label="MAC address" htmlFor="fix-mac">
            <Input id="fix-mac" className="font-mono" maxLength={50} autoComplete="off" value={mac} onChange={(e) => setMac(e.target.value)} />
          </Field>
          <Field label="Reason" htmlFor="fix-reason">
            <Textarea id="fix-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
      <DialogFooter>
        <Button key={confirming ? "back" : "cancel"} type="button" variant="outline" onClick={confirming ? () => setConfirming(false) : onDone}>
          {confirming ? "Back" : "Cancel"}
        </Button>
        <Button key={confirming ? "confirm" : "next"} type="submit" disabled={!valid || save.isPending}>
          {confirming ? "Confirm changes" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}
