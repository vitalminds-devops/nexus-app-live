"use client";

import { SERIAL_STATUS_LABEL, type SerialStatus } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CustomerPicker } from "@/components/customer-picker";
import { Field } from "@/components/customer-form";
import { DateTimePicker } from "@/components/date-picker";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RefsError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { fromLocalInput, nowLocalInput } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Customer } from "@/lib/types";
import { RECOVERIES_PATH, useDebounced, useRefs, useWarehouseQuery } from "@/lib/warehouse";

const RECOVERY_SERIAL_LOOKUP = RECOVERIES_PATH + "/serial-lookup";

type Source = "business-center" | "warehouse";

export function RecordRecoveryDialog({ open, onOpenChange, source }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: Source;
}) {
  const returnFocus = useReturnFocus();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" {...returnFocus}>
        <RecordForm source={source} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

interface WarehouseHit {
  id: string;
  materialId: string;
  status: SerialStatus;
}

interface RecoveryCandidate {
  id: string;
  materialCode: string;
}

function RecordForm({ source, onDone }: { source: Source; onDone: () => void }) {
  const businessCenter = source === "business-center";
  const refs = useRefs(!businessCenter);
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [serialNo, setSerialNo] = useState("");
  const [pickedId, setPickedId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [pulledOutAt, setPulledOutAt] = useState(nowLocalInput);
  const [crewName, setCrewName] = useState("");
  const [napCode, setNapCode] = useState("");
  const [remarks, setRemarks] = useState("");
  const saving = useRef(false);

  const no = useDebounced(serialNo.trim());
  const currentNumber = no === serialNo.trim() && !!no;
  const warehouseLookup = useQuery({
    queryKey: ["/serials/lookup", no, tenantId],
    queryFn: () => api<{ found: WarehouseHit[]; missing: string[] }>(
      "POST", "/serials/lookup", { serialNos: [no], tenantId: tenantId ?? undefined },
    ),
    enabled: !businessCenter && currentNumber,
  });
  const recoveryLookup = useQuery({
    queryKey: [RECOVERY_SERIAL_LOOKUP, customer?.id, no, tenantId],
    queryFn: () => api<RecoveryCandidate[]>("POST", RECOVERY_SERIAL_LOOKUP, {
      customerId: customer?.id, serialNo: no, tenantId: tenantId ?? undefined,
    }),
    enabled: businessCenter && !!customer && currentNumber && !!tenantId,
  });
  const receiving = useWarehouseQuery<{ id: string; name: string }[]>(RECOVERIES_PATH + "/locations", undefined, businessCenter);
  const locations = businessCenter ? receiving.data ?? [] : refs.locationList.filter((location) => location.isActive);

  const found = currentNumber ? warehouseLookup.data?.found ?? [] : [];
  const warehouseCandidates = found.filter((hit) => hit.status === "INSTALLED").map((hit) => ({
    id: hit.id,
    materialCode: refs.materials.get(hit.materialId)?.code ?? hit.materialId,
  }));
  const lookup = businessCenter ? recoveryLookup : warehouseLookup;
  const lookupRequested = currentNumber && (!businessCenter || !!customer);
  const installed = businessCenter
    ? lookupRequested && recoveryLookup.isSuccess ? recoveryLookup.data : []
    : warehouseCandidates;
  const picked = installed.find((hit) => hit.id === pickedId);
  const choiceExpired = businessCenter && !!pickedId && !picked;
  const needsMaterial = installed.length > 1 || (choiceExpired && installed.length === 1);
  const serial = needsMaterial ? picked : installed[0];
  let serialProblem: string | undefined;
  if (lookupRequested && lookup.isSuccess && installed.length === 0) {
    if (businessCenter) {
      serialProblem = "No installed unit matches this customer and serial number.";
    } else {
      const statuses = [...new Set(found.map((hit) => SERIAL_STATUS_LABEL[hit.status]))].join(", ");
      serialProblem = found.length === 0 ? "Not found" : "Not installed (" + statuses + ")";
    }
  }

  const save = useMutation({
    mutationFn: () =>
      api("POST", RECOVERIES_PATH, {
        customerId: customer?.id,
        serialId: serial?.id,
        locationId,
        pulledOutAt: fromLocalInput(pulledOutAt),
        crewName: crewName.trim() || undefined,
        napCode: napCode.trim() || undefined,
        remarks: remarks.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Recovery recorded");
      for (const path of [RECOVERIES_PATH, RECOVERY_SERIAL_LOOKUP, "/serials/lookup", "/serials", "/stock/summary", "/stock/balances", "/stock/movements"]) {
        void qc.invalidateQueries({ queryKey: [path] });
      }
      onDone();
    },
    onError: (error) => {
      if (!businessCenter) {
        toast.error(error instanceof ApiError ? error.message : "Could not record the recovery");
        return;
      }
      if (error instanceof ApiError && error.status === 404) void receiving.refetch();
      if (error instanceof ApiError && error.status === 409) void recoveryLookup.refetch();
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const locationReady = businessCenter
    ? receiving.isSuccess && !receiving.isFetching && locations.some((location) => location.id === locationId)
    : !!locationId;
  const serialReady = !!serial && (!businessCenter || !recoveryLookup.isFetching);
  // Warehouse locations come from the reference lists; never save while they failed.
  const valid = !!customer && serialReady && locationReady && !!fromLocalInput(pulledOutAt) && (businessCenter || !refs.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || saving.current) return;
    saving.current = true;
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Record recovery</DialogTitle>
        <DialogDescription>Choose the customer, their installed serial, and the location receiving the unit.</DialogDescription>
      </DialogHeader>
      {!businessCenter && <RefsError refs={refs} focusAfter={() => document.getElementById("rec-location")} />}
      <Field label="Customer" htmlFor="rec-customer">
        <CustomerPicker
          id="rec-customer"
          value={customer}
          onChange={(next) => { setCustomer(next); setPickedId(""); }}
          tenantId={businessCenter ? tenantId ?? undefined : undefined}
        />
      </Field>
      <Field label="Serial number" htmlFor="rec-serial">
        <Input
          id="rec-serial"
          value={serialNo}
          onChange={(e) => { setSerialNo(e.target.value); setPickedId(""); }}
          maxLength={100}
          autoComplete="off"
          disabled={businessCenter && !customer}
        />
        {lookupRequested && lookup.isError && (
          <div className="flex items-center gap-2">
            <p role="status" className="text-xs text-destructive">{lookup.error.message}</p>
            {businessCenter && <Button type="button" size="sm" variant="ghost" onClick={() => void lookup.refetch()}>Retry serial lookup</Button>}
          </div>
        )}
        {serialProblem && <p role="status" className="text-xs text-destructive">{serialProblem}</p>}
        {needsMaterial && (
          <NativeSelect aria-label="Material" value={picked?.id ?? ""} onChange={(e) => setPickedId(e.target.value)} className="w-full!">
            <NativeSelectOption value="">{choiceExpired ? "Pick an available material" : "This number exists on several materials. Pick one"}</NativeSelectOption>
            {installed.map((hit) => <NativeSelectOption key={hit.id} value={hit.id}>{hit.materialCode}</NativeSelectOption>)}
          </NativeSelect>
        )}
        {serial && <p role="status" className="text-xs text-muted-foreground">Installed · {serial.materialCode}</p>}
      </Field>
      <Field label="Receiving location" htmlFor="rec-location">
        <NativeSelect id="rec-location" value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full!">
          <NativeSelectOption value="">{businessCenter && receiving.isPending ? "Loading locations…" : "Select a location"}</NativeSelectOption>
          {locations.map((location) => <NativeSelectOption key={location.id} value={location.id}>{location.name}</NativeSelectOption>)}
        </NativeSelect>
        {businessCenter && receiving.isError && (
          <div className="flex items-center gap-2">
            <p role="status" className="text-xs text-destructive">{receiving.error.message}</p>
            <Button type="button" size="sm" variant="ghost" onClick={() => void receiving.refetch()}>Retry receiving locations</Button>
          </div>
        )}
        {businessCenter && receiving.data?.length === 0 && (
          <p role="status" className="text-xs text-muted-foreground">No active receiving locations.</p>
        )}
      </Field>
      <Field label="Pulled out" htmlFor="rec-when">
        <DateTimePicker id="rec-when" value={pulledOutAt} onChange={setPulledOutAt} clearable />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Crew name" htmlFor="rec-crew">
          <Input id="rec-crew" value={crewName} onChange={(e) => setCrewName(e.target.value)} maxLength={100} />
        </Field>
        <Field label="NAP code" htmlFor="rec-nap">
          <Input id="rec-nap" value={napCode} onChange={(e) => setNapCode(e.target.value)} maxLength={50} />
        </Field>
      </div>
      <Field label="Remarks" htmlFor="rec-remarks">
        <Textarea id="rec-remarks" rows={2} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      {businessCenter && save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={!valid || save.isPending}>Record recovery</Button>
      </DialogFooter>
    </form>
  );
}
