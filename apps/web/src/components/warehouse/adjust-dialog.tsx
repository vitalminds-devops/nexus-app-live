"use client";

import { ADJUSTMENT_KINDS, ADJUSTMENT_KIND_LABEL, WRITE_OFF_REASONS, WRITE_OFF_REASON_LABEL, type AdjustmentKind, type WriteOffReason } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RefsError } from "@/components/warehouse/list-parts";
import { ReelPicker, SerialPicker } from "@/components/warehouse/unit-picker";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { useRefs, type Reel, type Serial } from "@/lib/warehouse";

type Initial = { materialId?: string; locationId?: string; kind?: AdjustmentKind; serial?: Serial; reel?: Reel };

const DESCRIPTION: Record<AdjustmentKind, string> = {
  COUNT: "Correct the count of a bulk material at one location.",
  SERIAL_WRITE_OFF: "Take a good serial out of stock as defective. It stays on record.",
  SERIAL_FOUND: "Add a serialized unit that turned up without a delivery.",
  REEL_SET: "Set how many meters are left on a reel after measuring it.",
  SERIAL_RESTORE: "A written-off serial turned up: put it back in stock as good. The write-off stays on record.",
};
const SUBMIT: Record<AdjustmentKind, [string, string]> = {
  COUNT: ["Adjust stock", "Confirm adjustment"],
  SERIAL_WRITE_OFF: ["Write off", "Confirm write off"],
  SERIAL_FOUND: ["Add found serial", "Confirm found serial"],
  REEL_SET: ["Set remaining", "Confirm reel length"],
  SERIAL_RESTORE: ["Restore", "Confirm restore"],
};
const DONE: Record<AdjustmentKind, string> = { COUNT: "Stock adjusted", SERIAL_WRITE_OFF: "Serial written off", SERIAL_FOUND: "Serial added", REEL_SET: "Reel length set", SERIAL_RESTORE: "Serial restored" };

/** Correct stock by kind: a bulk count, a serial written off or found, or a reel's remaining meters. Every correction is a document with a reason. */
export function AdjustDialog({ open, onOpenChange, ...initial }: { open: boolean; onOpenChange: (open: boolean) => void } & Initial) {
  // Opened from a row menu, the dialog has no Trigger: focus goes back to the menu button that opened it.
  const returnFocus = useReturnFocus();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...returnFocus} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <AdjustForm onDone={() => onOpenChange(false)} {...initial} />
      </DialogContent>
    </Dialog>
  );
}

function AdjustForm({ onDone, materialId: m0, locationId: l0, kind: k0, serial: s0, reel: r0 }: { onDone: () => void } & Initial) {
  const refs = useRefs();
  const qc = useQueryClient();
  // A serial or reel given by its row fixes the kind; otherwise the staff member picks it.
  const fixed = !!(s0 || r0);
  const [kind, setKind] = useState<AdjustmentKind>(k0 ?? (s0 ? (s0.status === "DEFECTIVE" ? "SERIAL_RESTORE" : "SERIAL_WRITE_OFF") : r0 ? "REEL_SET" : "COUNT"));
  const [materialId, setMaterialId] = useState(m0 ?? "");
  const [locationId, setLocationId] = useState(l0 ?? "");
  const [delta, setDelta] = useState("");
  const [serial, setSerial] = useState<Serial | null>(s0 ?? null);
  const [reasonCode, setReasonCode] = useState<WriteOffReason | "">("");
  const [serialNo, setSerialNo] = useState("");
  const [mac, setMac] = useState("");
  const [reel, setReel] = useState<Reel | null>(r0 ?? null);
  const [meters, setMeters] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Repeated submits before the next render must not post the adjustment twice.
  const saving = useRef(false);
  const confirmText = useRef<HTMLParagraphElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming) confirmText.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);

  const material = refs.materials.get(materialId);
  const location = refs.locations.get(locationId);
  const unit = material && refs.units.get(material.unitId)?.name;
  const n = Number(delta);
  const m = Number(meters);
  const metersHint =
    meters === "" || !reel
      ? null
      : !Number.isInteger(m) || m < 0
        ? "Enter a whole number of meters, 0 or more."
        : m > reel.totalMeters
          ? `The reel holds at most ${reel.totalMeters} m.`
          : m === reel.remainingMeters
            ? `The reel already has ${reel.remainingMeters} m left.`
            : null;
  const reasonOk = reason.trim().length >= 1 && reason.length <= 500;
  const valid =
    reasonOk &&
    (kind === "COUNT"
      ? material?.kind === "BULK" && !!location && Number.isInteger(n) && n !== 0 && Math.abs(n) <= 1_000_000
      : kind === "SERIAL_RESTORE"
        ? !!serial
      : kind === "SERIAL_WRITE_OFF"
        ? !!serial && !!reasonCode
        : kind === "SERIAL_FOUND"
          ? material?.kind === "SERIALIZED" && !!location && serialNo.trim().length >= 1 && serialNo.length <= 100 && mac.length <= 50
          : !!reel && meters !== "" && metersHint === null);

  const body = (): object => {
    const why = reason.trim();
    // The API takes the tenant from the location or the unit; it rejects a tenantId field.
    if (kind === "SERIAL_RESTORE") return { kind, serialId: serial!.id, reason: why };
    if (kind === "SERIAL_WRITE_OFF") return { kind, serialId: serial!.id, reasonCode, reason: why };
    if (kind === "SERIAL_FOUND") return { kind, materialId, locationId, serialNo: serialNo.trim(), ...(mac.trim() ? { macAddress: mac.trim() } : {}), reason: why };
    if (kind === "REEL_SET") return { kind, reelId: reel!.id, meters: m, expectedMeters: reel!.remainingMeters, reason: why };
    return { kind, materialId, locationId, quantityDelta: n, reason: why };
  };

  const save = useMutation({
    mutationFn: () => api("POST", "/stock-adjustments", body()),
    onSuccess: () => {
      toast.success(DONE[kind]);
      for (const path of ["/stock/summary", "/stock/balances", "/stock/movements", "/serials", "/reels", "/dashboards/warehouse"]) void qc.invalidateQueries({ queryKey: [path] });
      onDone();
    },
    onError: (e) => {
      const message = e instanceof ApiError ? e.message : "Could not adjust the stock";
      // A count keeps its toast; the new kinds say what is wrong where the fields are.
      if (kind === "COUNT") toast.error(message);
      else setError(message);
      // A stale reel or serial: refetch so reopening from the row sends what is there now.
      if (e instanceof ApiError && e.status === 409) for (const path of ["/reels", "/serials"]) void qc.invalidateQueries({ queryKey: [path] });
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
      setError(null);
      save.mutate();
    }
  };

  const confirmSentence = () => {
    if (kind === "SERIAL_RESTORE") return `Restore ${serial?.serialNo} (${refs.materials.get(serial?.materialId ?? "")?.code}) to good stock at ${refs.locations.get(serial?.locationId ?? "")?.name}?`;
    if (kind === "SERIAL_WRITE_OFF") return `Write off ${serial?.serialNo} (${refs.materials.get(serial?.materialId ?? "")?.code}) as ${WRITE_OFF_REASON_LABEL[reasonCode || "OTHER"].toLowerCase()}? It leaves stock and is marked defective.`;
    if (kind === "SERIAL_FOUND") return `Add ${material?.code} serial ${serialNo.trim()} to ${location?.name}?`;
    if (kind === "REEL_SET") return `Set reel ${reel?.reelNo} (${refs.materials.get(reel?.materialId ?? "")?.code}) from ${reel?.remainingMeters} m to ${m} m remaining?`;
    return `${n < 0 ? "Remove" : "Add"} ${Math.abs(n)} ${unit} of ${material?.code} ${n < 0 ? "from" : "to"} ${location?.name}?`;
  };

  const select = (id: string, label: string, value: string, set: (v: string) => void, options: { id: string; text: string }[], empty: string) => (
    <Field label={label} htmlFor={id}>
      <NativeSelect id={id} value={value} onChange={(e) => set(e.target.value)} className="w-full!">
        <NativeSelectOption value="">{empty}</NativeSelectOption>
        {options.map((x) => (
          <NativeSelectOption key={x.id} value={x.id}>
            {x.text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
  const bulkOrSerial = kind === "COUNT" || kind === "SERIAL_FOUND";
  const [next, done] = SUBMIT[kind];

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Adjust stock</DialogTitle>
        <DialogDescription>{DESCRIPTION[kind]}</DialogDescription>
      </DialogHeader>
      <RefsError refs={refs} focusAfter={() => document.getElementById("adj-material") ?? document.getElementById("adj-kind") ?? confirmText.current} />
      {error && (
        <Alert ref={errorBox} tabIndex={-1} variant="destructive" className="outline-none">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {confirming ? (
        <p ref={confirmText} tabIndex={-1} className="text-sm outline-none">
          {confirmSentence()}
        </p>
      ) : (
        <>
          {!fixed && (
            <Field label="Kind" htmlFor="adj-kind">
              <NativeSelect
                id="adj-kind"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as AdjustmentKind);
                  setMaterialId(""); // the other kind lists other materials
                  setError(null);
                }}
                className="w-full!"
              >
                {ADJUSTMENT_KINDS.map((k) => (
                  <NativeSelectOption key={k} value={k}>
                    {ADJUSTMENT_KIND_LABEL[k]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          {bulkOrSerial &&
            select(
              "adj-material",
              "Material",
              materialId,
              setMaterialId,
              refs.materialList.filter((x) => x.isActive && x.kind === (kind === "COUNT" ? "BULK" : "SERIALIZED")).map((x) => ({ id: x.id, text: `${x.code} · ${x.description}` })),
              "Select a material",
            )}
          {bulkOrSerial && select("adj-location", "Location", locationId, setLocationId, refs.locationList.filter((x) => x.isActive).map((x) => ({ id: x.id, text: x.name })), "Select a location")}
          {kind === "COUNT" && (
            <Field label={`Change${unit ? ` (${unit})` : ""}`} htmlFor="adj-delta">
              <Input id="adj-delta" type="number" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="-5 removes, 5 adds" />
              {delta !== "" && (!Number.isInteger(n) || n === 0 || Math.abs(n) > 1_000_000) && (
                <p className="text-xs text-destructive">{Math.abs(n) > 1_000_000 ? "Enter a number between -1,000,000 and 1,000,000." : "Enter a whole number other than 0."}</p>
              )}
            </Field>
          )}
          {(kind === "SERIAL_WRITE_OFF" || kind === "SERIAL_RESTORE") && (
            <>
              <Field label="Serial" htmlFor="adj-serial">
                {s0 ? (
                  <p id="adj-serial" className="rounded-lg border px-3 py-2 text-sm">
                    <span className="font-mono text-[13px]">{s0.serialNo}</span>
                    <span className="text-muted-foreground"> · {refs.materials.get(s0.materialId)?.code}</span>
                  </p>
                ) : (
                  <SerialPicker id="adj-serial" value={serial} onChange={setSerial} status={kind === "SERIAL_RESTORE" ? "DEFECTIVE" : "GOOD"} />
                )}
              </Field>
              {kind === "SERIAL_WRITE_OFF" && select("adj-reason-code", "Write-off reason", reasonCode, (v) => setReasonCode(v as WriteOffReason | ""), WRITE_OFF_REASONS.map((r) => ({ id: r, text: WRITE_OFF_REASON_LABEL[r] })), "Select why")}
            </>
          )}
          {kind === "SERIAL_FOUND" && (
            <>
              <Field label="Serial number" htmlFor="adj-serial-no">
                <Input id="adj-serial-no" className="font-mono" maxLength={100} autoComplete="off" value={serialNo} onChange={(e) => setSerialNo(e.target.value)} />
              </Field>
              <Field label="MAC address (optional)" htmlFor="adj-mac">
                <Input id="adj-mac" className="font-mono" maxLength={50} autoComplete="off" value={mac} onChange={(e) => setMac(e.target.value)} />
              </Field>
            </>
          )}
          {kind === "REEL_SET" && (
            <>
              <Field label="Reel" htmlFor="adj-reel">
                {r0 ? (
                  <p id="adj-reel" className="rounded-lg border px-3 py-2 text-sm">
                    <span className="font-mono text-[13px]">{r0.reelNo}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {refs.materials.get(r0.materialId)?.code} · {refs.locations.get(r0.locationId)?.name}
                    </span>
                  </p>
                ) : (
                  <ReelPicker id="adj-reel" value={reel} onChange={setReel} />
                )}
              </Field>
              <Field label="Remaining meters" htmlFor="adj-meters">
                <Input id="adj-meters" type="number" step={1} min={0} value={meters} onChange={(e) => setMeters(e.target.value)} placeholder={reel ? `Now ${reel.remainingMeters} m of ${reel.totalMeters} m` : undefined} />
                {metersHint && <p className="text-xs text-destructive">{metersHint}</p>}
              </Field>
            </>
          )}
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
          {confirming ? done : next}
        </Button>
      </DialogFooter>
    </form>
  );
}
