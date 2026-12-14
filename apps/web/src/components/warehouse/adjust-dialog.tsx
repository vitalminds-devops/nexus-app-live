"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RefsError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useRefs } from "@/lib/warehouse";

/** Correct a BULK material's count at a location with a signed quantity and a reason. */
export function AdjustDialog({
  open,
  onOpenChange,
  materialId,
  locationId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  materialId?: string;
  locationId?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <AdjustForm onDone={() => onOpenChange(false)} materialId={materialId} locationId={locationId} />
      </DialogContent>
    </Dialog>
  );
}

function AdjustForm({ onDone, materialId: m0, locationId: l0 }: { onDone: () => void; materialId?: string; locationId?: string }) {
  const refs = useRefs();
  const qc = useQueryClient();
  const [materialId, setMaterialId] = useState(m0 ?? "");
  const [locationId, setLocationId] = useState(l0 ?? "");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  // Repeated submits before the next render must not post the adjustment twice.
  const saving = useRef(false);
  const confirmText = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (confirming) confirmText.current?.focus();
  }, [confirming]);

  const material = refs.materials.get(materialId);
  const location = refs.locations.get(locationId);
  const unit = material && refs.units.get(material.unitId)?.name;
  const n = Number(delta);
  const valid = !!material && !!location && Number.isInteger(n) && n !== 0 && Math.abs(n) <= 1_000_000 && reason.trim().length >= 1 && reason.length <= 500;

  const save = useMutation({
    // The API takes the tenant from the location; it rejects a tenantId field.
    mutationFn: () => api("POST", "/stock-adjustments", { materialId, locationId, quantityDelta: n, reason: reason.trim() }),
    onSuccess: () => {
      toast.success("Stock adjusted");
      for (const path of ["/stock/summary", "/stock/balances", "/stock/movements"]) void qc.invalidateQueries({ queryKey: [path] });
      onDone();
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "Could not adjust the stock");
      setConfirming(false);
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || refs.error) return;
    if (!confirming) setConfirming(true);
    else if (!saving.current) {
      saving.current = true;
      save.mutate();
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Adjust stock</DialogTitle>
        <DialogDescription>Correct the count of a bulk material at one location. Serialized units and reels are changed by their own documents.</DialogDescription>
      </DialogHeader>
      <RefsError refs={refs} focusAfter={() => document.getElementById("adj-material") ?? confirmText.current} />
      {confirming ? (
        <p ref={confirmText} tabIndex={-1} className="text-sm outline-none">
          {n < 0 ? "Remove" : "Add"} {Math.abs(n)} {unit} of {material?.code} {n < 0 ? "from" : "to"} {location?.name}?
        </p>
      ) : (
        <>
          <Field label="Material" htmlFor="adj-material">
            <NativeSelect id="adj-material" value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="w-full!">
              <NativeSelectOption value="">Select a material</NativeSelectOption>
              {refs.materialList
                .filter((x) => x.isActive && x.kind === "BULK")
                .map((x) => (
                  <NativeSelectOption key={x.id} value={x.id}>
                    {x.code} · {x.description}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </Field>
          <Field label="Location" htmlFor="adj-location">
            <NativeSelect id="adj-location" value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full!">
              <NativeSelectOption value="">Select a location</NativeSelectOption>
              {refs.locationList
                .filter((x) => x.isActive)
                .map((x) => (
                  <NativeSelectOption key={x.id} value={x.id}>
                    {x.name}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </Field>
          <Field label={`Change${unit ? ` (${unit})` : ""}`} htmlFor="adj-delta">
            <Input id="adj-delta" type="number" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="-5 removes, 5 adds" />
            {delta !== "" && (!Number.isInteger(n) || n === 0 || Math.abs(n) > 1_000_000) && (
              <p className="text-xs text-destructive">{Math.abs(n) > 1_000_000 ? "Enter a number between -1,000,000 and 1,000,000." : "Enter a whole number other than 0."}</p>
            )}
          </Field>
          <Field label="Reason" htmlFor="adj-reason">
            <Textarea id="adj-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
      <DialogFooter>
        <Button key={confirming ? "back" : "cancel"} type="button" variant="outline" onClick={confirming ? () => setConfirming(false) : onDone}>
          {confirming ? "Back" : "Cancel"}
        </Button>
        <Button key={confirming ? "confirm" : "next"} type="submit" disabled={!valid || save.isPending || !!refs.error}>
          {confirming ? "Confirm adjustment" : "Adjust stock"}
        </Button>
      </DialogFooter>
    </form>
  );
}
