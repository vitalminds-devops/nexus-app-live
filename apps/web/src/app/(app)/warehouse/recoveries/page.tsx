"use client";

import { SERIAL_STATUS_LABEL, type SerialStatus } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { Field, pillSelectClass, selectClass } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { date, fromLocalInput, fullName, nowLocalInput, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Customer } from "@/lib/types";
import { useRefs, useWarehouseQuery, type Recovery } from "@/lib/warehouse";

export default function RecoveriesPage() {
  const me = useMe();
  const refs = useRefs();
  const [locationId, setLocationId] = useState("");
  const [recording, setRecording] = useState(false);
  const cursor = useCursor();
  const list = useWarehouseQuery<Recovery[]>("/terminated-subscriber-recoveries", { locationId: locationId || undefined, after: cursor.after, limit: PAGE_SIZE });
  const tz = me.tenant?.timezone;

  return (
    <div>
      <PageHeader
        title="Recoveries"
        description="Equipment pulled out of terminated subscribers and returned to the warehouse."
        actions={
          can(me, "TERMINATED_SUBSCRIBERS", "C") && (
            <Button onClick={() => setRecording(true)}>
              <Plus /> Record recovery
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <select
          aria-label="Location"
          value={locationId}
          onChange={(e) => {
            cursor.reset();
            setLocationId(e.target.value);
          }}
          className={`${pillSelectClass} max-w-56`}
        >
          <option value="">All locations</option>
          {refs.locationList.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[860px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Customer</TableHead>
                  <TableHead>Serial</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Pulled out</TableHead>
                  <TableHead>Crew</TableHead>
                  <TableHead>NAP</TableHead>
                  <TableHead className="pr-4">Recorded by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending &&
                  Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={7} className="pl-4">
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {list.data?.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-4">
                      <div className="font-medium">{fullName(r.customer)}</div>
                      {r.customer.accountNumber && <div className="text-xs text-muted-foreground">{r.customer.accountNumber}</div>}
                    </TableCell>
                    <TableCell>{r.serial.serialNo}</TableCell>
                    <TableCell>{refs.locations.get(r.locationId)?.name ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{date(r.pulledOutAt, tz)}</TableCell>
                    <TableCell>{r.crewName ?? "—"}</TableCell>
                    <TableCell>{r.napCode ?? "—"}</TableCell>
                    <TableCell className="pr-4">{`${r.createdBy.firstName} ${r.createdBy.lastName}`}</TableCell>
                  </TableRow>
                ))}
                {list.data?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                      {locationId ? "No recoveries at this location." : "No recoveries yet."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          <CursorPager cursor={cursor} rows={list.data} />
        </>
      )}
      <Dialog open={recording} onOpenChange={setRecording}>
        <DialogContent className="sm:max-w-lg">
          <RecordForm onDone={() => setRecording(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface Hit {
  id: string;
  serialNo: string;
  materialId: string;
  status: SerialStatus;
}

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function RecordForm({ onDone }: { onDone: () => void }) {
  const refs = useRefs();
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [serialNo, setSerialNo] = useState("");
  const [pickedId, setPickedId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [pulledOutAt, setPulledOutAt] = useState(nowLocalInput);
  const [crewName, setCrewName] = useState("");
  const [napCode, setNapCode] = useState("");
  const [remarks, setRemarks] = useState("");

  const q = useDebounced(search.trim());
  // Not useWarehouseQuery: /customers takes no tenantId (it rejects one) and scopes by the caller.
  const customers = useQuery({
    queryKey: ["/customers", q],
    queryFn: () => api<Customer[]>("GET", `/customers${qs({ q, limit: 6 })}`),
    enabled: q.length >= 2 && !customer,
  });
  const no = useDebounced(serialNo.trim());
  const lookup = useQuery({
    queryKey: ["/serials/lookup", no, tenantId],
    queryFn: () => api<{ found: Hit[]; missing: string[] }>("POST", "/serials/lookup", { serialNos: [no], tenantId: tenantId ?? undefined }),
    enabled: !!no,
  });

  const settled = no === serialNo.trim() && !!lookup.data;
  const found = settled ? lookup.data.found : [];
  const installed = found.filter((s) => s.status === "INSTALLED");
  const serial = installed.length === 1 ? installed[0] : installed.find((s) => s.id === pickedId);
  const serialProblem = !settled
    ? null
    : found.length === 0
      ? "Not found"
      : installed.length === 0
        ? `Not installed (${[...new Set(found.map((s) => SERIAL_STATUS_LABEL[s.status]))].join(", ")})`
        : null;

  const save = useMutation({
    mutationFn: () =>
      api("POST", "/terminated-subscriber-recoveries", {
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
      for (const path of ["/terminated-subscriber-recoveries", "/serials", "/stock/summary", "/stock/balances", "/stock/movements"]) void qc.invalidateQueries({ queryKey: [path] });
      onDone();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not record the recovery"),
  });

  const valid = !!customer && !!serial && !!locationId && !!fromLocalInput(pulledOutAt);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Record recovery</DialogTitle>
        <DialogDescription>Record equipment pulled out of a terminated subscriber. The serial must be installed; it returns to stock as Terminated.</DialogDescription>
      </DialogHeader>
      <Field label="Customer" htmlFor="rec-customer">
        {customer ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
            <span>
              {fullName(customer)}
              {customer.accountNumber && <span className="text-muted-foreground"> · {customer.accountNumber}</span>}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setCustomer(null)}>
              Change
            </Button>
          </div>
        ) : (
          <>
            <Input id="rec-customer" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or account number" autoComplete="off" />
            {customers.isError && <p className="text-xs text-destructive">{customers.error.message}</p>}
            {customers.data?.length === 0 && <p className="text-xs text-muted-foreground">No customers match.</p>}
            {!!customers.data?.length && (
              <ul className="divide-y rounded-lg border">
                {customers.data.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setCustomer(c)} className="w-full px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                      {fullName(c)}
                      {c.accountNumber && <span className="text-muted-foreground"> · {c.accountNumber}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Field>
      <Field label="Serial number" htmlFor="rec-serial">
        <Input id="rec-serial" value={serialNo} onChange={(e) => setSerialNo(e.target.value)} maxLength={100} autoComplete="off" />
        {lookup.isError && <p className="text-xs text-destructive">{lookup.error.message}</p>}
        {serialProblem && <p className="text-xs text-destructive">{serialProblem}</p>}
        {installed.length > 1 && (
          <select aria-label="Material" value={pickedId} onChange={(e) => setPickedId(e.target.value)} className={selectClass}>
            <option value="">This number exists on several materials. Pick one</option>
            {installed.map((s) => (
              <option key={s.id} value={s.id}>
                {refs.materials.get(s.materialId)?.code ?? s.materialId}
              </option>
            ))}
          </select>
        )}
        {serial && <p className="text-xs text-muted-foreground">Installed · {refs.materials.get(serial.materialId)?.code}</p>}
      </Field>
      <Field label="Receiving location" htmlFor="rec-location">
        <select id="rec-location" value={locationId} onChange={(e) => setLocationId(e.target.value)} className={selectClass}>
          <option value="">Select a location</option>
          {refs.locationList
            .filter((l) => l.isActive)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Pulled out" htmlFor="rec-when">
        <Input id="rec-when" type="datetime-local" value={pulledOutAt} onChange={(e) => setPulledOutAt(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Crew name" htmlFor="rec-crew">
          <Input id="rec-crew" value={crewName} maxLength={100} onChange={(e) => setCrewName(e.target.value)} />
        </Field>
        <Field label="NAP code" htmlFor="rec-nap">
          <Input id="rec-nap" value={napCode} maxLength={50} onChange={(e) => setNapCode(e.target.value)} />
        </Field>
      </div>
      <Field label="Remarks" htmlFor="rec-remarks">
        <Textarea id="rec-remarks" rows={2} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid || save.isPending}>
          Record recovery
        </Button>
      </DialogFooter>
    </form>
  );
}
