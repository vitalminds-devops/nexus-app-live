"use client";

import { MATERIAL_KIND_LABEL } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { DatePicker } from "@/components/date-picker";
import { DetailHeader } from "@/components/detail-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { NewFooter, PageTabs } from "@/components/warehouse/detail-parts";
import { SerialEntry, type SerialRow } from "@/components/warehouse/serial-entry";
import { api, ApiError } from "@/lib/api";
import { useMe, useSession } from "@/lib/session";
import { useRefs, type Material } from "@/lib/warehouse";

// API limits (CreateDeliveryDto).
const MAX_ITEMS = 200;
const MAX_SERIALS = 2000;
const MAX_REELS = 500;
const MAX_METERS = 100_000;

interface ReelRow {
  key: string;
  reelNo: string;
  meters: string;
  serialNo: string;
}

interface Item {
  key: string;
  materialId: string;
  serials: SerialRow[];
  /** The serial list (by `serialKey`) the last lookup answered for. */
  checked: string;
  reels: ReelRow[];
  quantity: string;
}

interface Lookup {
  found: { id: string; serialNo: string; macAddress: string | null; materialId: string }[];
  missing: string[];
}

type Update = (key: string, fn: (item: Item) => Item) => void;

// serial_no and mac_address are citext: compare lowercased.
const serialKey = (rows: SerialRow[]) => rows.map((r) => `${r.serialNo}\t${r.macAddress ?? ""}`.toLowerCase()).join("\n");
const needsCheck = (i: Item) => i.serials.length > 0 && i.serials.length <= MAX_SERIALS && i.checked !== serialKey(i.serials);
// Local list keys; crypto.randomUUID needs a secure context.
let seq = 0;
const nextKey = () => String(++seq);
const newReel = (): ReelRow => ({ key: nextKey(), reelNo: "", meters: "2000", serialNo: "" });
const whole = (v: string, max = Number.MAX_SAFE_INTEGER) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= max;

/** Marks rows the tenant already has: the serial under this material, or the MAC under any serial. */
function flag(rows: SerialRow[], res: Lookup, materialId: string): SerialRow[] {
  // MAC hits come back for every material; a serial counts as taken only under the same material.
  const bySerial = new Map(res.found.filter((f) => f.materialId === materialId).map((f) => [f.serialNo.toLowerCase(), f]));
  const byMac = new Map(res.found.flatMap((f) => (f.macAddress ? [[f.macAddress.toLowerCase(), f] as const] : [])));
  return rows.map(({ serialNo, macAddress }) => {
    const hit = bySerial.get(serialNo.toLowerCase());
    const mac = macAddress ? byMac.get(macAddress.toLowerCase()) : undefined;
    return { serialNo, macAddress, serialId: hit?.id, problem: hit ? "Already in stock records" : mac ? `MAC already used by ${mac.serialNo}` : undefined };
  });
}

function itemValid(i: Item, kind: Material["kind"] | undefined) {
  if (kind === "SERIALIZED") return i.serials.length > 0 && i.serials.length <= MAX_SERIALS;
  if (kind === "REEL") return i.reels.length > 0 && i.reels.length <= MAX_REELS && i.reels.every((r) => r.reelNo.trim() && whole(r.meters, MAX_METERS));
  return whole(i.quantity);
}

export default function NewDeliveryPage() {
  const me = useMe();
  const refs = useRefs();
  const router = useRouter();
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [locationId, setLocationId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: me.tenant?.timezone }).format(new Date()));
  const [mrfNumber, setMrfNumber] = useState("");
  const [shippingNumber, setShippingNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const recheck = useRef(false);
  // Repeated submits before the next render must not save the delivery twice.
  const saving = useRef(false);
  const update = useCallback<Update>((key, fn) => setItems((xs) => xs.map((x) => (x.key === key ? fn(x) : x))), []);

  const kindOf = (i: Item) => refs.materials.get(i.materialId)?.kind;
  const problems = items.some((i) => i.serials.some((r) => r.problem));
  const checking = items.some(needsCheck);
  // After a refused save, the serials are checked again; show the first one that is now flagged.
  useEffect(() => {
    if (!recheck.current || checking) return;
    recheck.current = false;
    document.querySelector("[data-problem]")?.scrollIntoView({ block: "nearest" });
  }, [checking]);
  // First thing standing between the user and Save, said next to the button.
  const blocker = !locationId
    ? "Pick a location to save."
    : !deliveryDate
      ? "Pick a delivery date to save."
      : items.length === 0
        ? "Add a material to save."
        : items.length > MAX_ITEMS
          ? `Keep it to ${MAX_ITEMS} materials to save.`
          : !items.every((i) => itemValid(i, kindOf(i)))
            ? "Give every material its serials, reels or quantity to save."
            : problems
              ? "Remove the flagged serials to save."
              : null;
  const valid = !blocker;

  const save = useMutation({
    mutationFn: () => {
      const optional = (v: string) => v.trim() || undefined;
      return api<{ id: string }>("POST", "/deliveries", {
        locationId,
        deliveryDate,
        mrfNumber: optional(mrfNumber),
        shippingNumber: optional(shippingNumber),
        remarks: optional(remarks),
        items: items.map((i) => {
          const kind = kindOf(i);
          if (kind === "SERIALIZED") return { materialId: i.materialId, serials: i.serials.map(({ serialNo, macAddress }) => ({ serialNo, macAddress })) };
          if (kind === "REEL") return { materialId: i.materialId, reels: i.reels.map((r) => ({ reelNo: r.reelNo.trim(), meters: Number(r.meters), serialNo: optional(r.serialNo) })) };
          return { materialId: i.materialId, quantity: Number(i.quantity) };
        }),
        tenantId: tenantId ?? undefined,
      });
    },
    onSuccess: (d) => {
      for (const path of ["/deliveries", "/stock/summary", "/stock/balances", "/stock/movements", "/serials", "/reels"]) void qc.invalidateQueries({ queryKey: [path] });
      // cacheComponents keeps this page alive after navigating away; start the next delivery empty.
      setLocationId("");
      setMrfNumber("");
      setShippingNumber("");
      setRemarks("");
      setItems([]);
      toast.success("Delivery saved. Attach its documents here.");
      router.push(`/warehouse/deliveries/${d.id}`);
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "Could not save the delivery");
      // The 409 names no rows: look the serials up again so the taken ones get flagged.
      if (e instanceof ApiError && e.status === 409 && items.some((i) => i.serials.length)) {
        recheck.current = true;
        setItems((xs) => xs.map((x) => ({ ...x, checked: "" })));
      }
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || problems || checking || saving.current) return;
    saving.current = true;
    save.mutate();
  };
  const addMaterial = (materialId: string) =>
    materialId && setItems((xs) => [...xs, { key: nextKey(), materialId, serials: [], checked: "", reels: [newReel()], quantity: "" }]);
  const picked = new Set(items.map((i) => i.materialId));

  const [tab, setTab] = useState("details");
  const detailsValid = !!locationId && !!deliveryDate;

  const form = (
    <>
      {/* Scanners end every read with Enter: never let one submit the form from a text field. */}
      <form id="new-delivery" onSubmit={submit} onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()} className="max-w-4xl">
        <PageTabs
          label="New delivery steps"
          value={tab}
          onValueChange={setTab}
          tabs={[
            {
              value: "details",
              label: "Details",
              content: (
                <Card className="gap-4 p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Location (required)" htmlFor="dl-location">
                      <Select value={locationId} onValueChange={setLocationId}>
                        <SelectTrigger id="dl-location" className="w-full">
                          <SelectValue placeholder="Select a location" />
                        </SelectTrigger>
                        <SelectContent>
                          {/* The API takes deliveries into WAREHOUSE locations only. */}
                          {refs.locationList
                            .filter((l) => l.isActive && l.type === "WAREHOUSE")
                            .map((l) => (
                              <SelectItem key={l.id} value={l.id}>
                                {l.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Delivery date (required)" htmlFor="dl-date">
                      <DatePicker id="dl-date" value={deliveryDate} onChange={setDeliveryDate} className="w-full" />
                    </Field>
                    <Field label="MRF no. (optional)" htmlFor="dl-mrf">
                      <Input id="dl-mrf" maxLength={50} value={mrfNumber} onChange={(e) => setMrfNumber(e.target.value)} />
                    </Field>
                    <Field label="Shipping no. (optional)" htmlFor="dl-shipping">
                      <Input id="dl-shipping" maxLength={50} value={shippingNumber} onChange={(e) => setShippingNumber(e.target.value)} />
                    </Field>
                    <Field label="Remarks (optional)" htmlFor="dl-remarks" className="sm:col-span-2">
                      <Textarea id="dl-remarks" rows={2} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                    </Field>
                  </div>
                </Card>
              ),
            },
            {
              value: "items",
              label: "Items",
              content: (
                <Card className="gap-4 p-5">
                  {items.map((i) => {
                    const m = refs.materials.get(i.materialId);
                    return (
                      <div key={i.key} className="space-y-4 rounded-lg border p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium">{m?.code.slice(0, 2).toUpperCase()}</div>
                          <div className="min-w-0 flex-1">
                            <div className="font-medium">{m?.code}</div>
                            <div className="truncate text-xs text-muted-foreground">{m?.description}</div>
                          </div>
                          {m && <StatusBadge tone="neutral">{MATERIAL_KIND_LABEL[m.kind]}</StatusBadge>}
                          <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Remove ${m?.code ?? "item"}`} onClick={() => setItems((xs) => xs.filter((x) => x.key !== i.key))}>
                            <X />
                          </Button>
                        </div>
                        {m?.kind === "SERIALIZED" ? (
                          <SerialItem item={i} code={m.code} update={update} />
                        ) : m?.kind === "REEL" ? (
                          <ReelRows item={i} update={update} />
                        ) : (
                          <Field label={`Quantity${m ? ` (${refs.units.get(m.unitId)?.name ?? ""})` : ""}`} htmlFor={`qty-${i.key}`} className="max-w-48">
                            <Input id={`qty-${i.key}`} type="number" min={1} step={1} required value={i.quantity} onChange={(e) => update(i.key, (x) => ({ ...x, quantity: e.target.value }))} />
                            {i.quantity !== "" && !whole(i.quantity) && <p className="text-xs text-destructive">Enter a whole number of 1 or more.</p>}
                          </Field>
                        )}
                      </div>
                    );
                  })}
                  {items.length < MAX_ITEMS ? (
                    <Select value="" onValueChange={addMaterial}>
                      <SelectTrigger aria-label="Add material" className="w-full sm:max-w-sm">
                        <SelectValue placeholder="Add material" />
                      </SelectTrigger>
                      <SelectContent>
                        {refs.materialList
                          .filter((m) => m.isActive && !picked.has(m.id))
                          .map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.code} · {m.description}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground">A delivery holds at most {MAX_ITEMS} materials. Save this one and start another.</p>
                  )}
                  {items.length === 0 && <p className="text-sm text-muted-foreground">Add at least one material with a quantity.</p>}
                </Card>
              ),
            },
          ]}
        />
        {tab === "details" ? (
          <NewFooter key="next" hint={detailsValid ? "Ready for the items." : "Next is enabled once a location is chosen."} cancelHref="/warehouse/deliveries" label="Next: Items" disabled={!detailsValid} onClick={() => setTab("items")} />
        ) : (
          <NewFooter
            key="save"
            hint={blocker ?? "Ready to save."}
            problem={problems}
            cancelHref="/warehouse/deliveries"
            label={save.isPending ? "Saving…" : checking ? "Checking serials…" : "Save delivery"}
            disabled={!valid || checking || save.isPending}
            submit
          />
        )}
      </form>
    </>
  );

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Deliveries", href: "/warehouse/deliveries" }, { label: "New delivery" }]}
        title="New delivery"
        meta={["Receive stock into a warehouse. Attach its documents after saving."]}
      />
      {form}
    </>
  );
}

/** Scan or paste the units of one serialized material; each change is checked against stock records after 400 ms. */
function SerialItem({ item, code, update }: { item: Item; code: string; update: Update }) {
  const { tenantId } = useSession();
  const { key: itemKey, materialId, serials } = item;
  const pending = needsCheck(item);
  const key = serialKey(serials);

  useEffect(() => {
    if (!pending) return;
    let live = true;
    const answer = (fn: (x: Item) => Item) => live && update(itemKey, (x) => (serialKey(x.serials) === key ? fn({ ...x, checked: key }) : x));
    const timer = setTimeout(() => {
      // One entry per MAC: the API refuses repeated values.
      const macAddresses = [...new Map(serials.flatMap((r) => (r.macAddress ? [[r.macAddress.toLowerCase(), r.macAddress] as const] : []))).values()];
      api<Lookup>("POST", "/serials/lookup", { serialNos: serials.map((r) => r.serialNo), macAddresses: macAddresses.length ? macAddresses : undefined, materialId, tenantId: tenantId ?? undefined })
        .then((res) => answer((x) => ({ ...x, serials: flag(x.serials, res, materialId) })))
        .catch((e: unknown) => {
          // The server checks again on save, so a failed lookup does not block it.
          if (live) toast.error(e instanceof ApiError ? e.message : "Could not check the serials");
          answer((x) => x);
        });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [pending, key, serials, itemKey, materialId, tenantId, update]);

  return (
    <div className="space-y-2">
      <SerialEntry rows={serials} onChange={(rows) => update(itemKey, (x) => ({ ...x, serials: rows }))} withMac label={`${code} serials`} />
      {serials.length > MAX_SERIALS && <p className="text-sm text-destructive">At most {MAX_SERIALS.toLocaleString()} serials per material. Remove some or save them in another delivery.</p>}
    </div>
  );
}

function ReelRows({ item, update }: { item: Item; update: Update }) {
  const setReel = (key: string, patch: Partial<ReelRow>) => update(item.key, (x) => ({ ...x, reels: x.reels.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  return (
    <div className="space-y-3">
      {item.reels.map((r, n) => (
        <div key={r.key} className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_auto]">
          <Field label="Reel no." htmlFor={`reel-${r.key}`}>
            <Input id={`reel-${r.key}`} required maxLength={100} value={r.reelNo} onChange={(e) => setReel(r.key, { reelNo: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Meters" htmlFor={`m-${r.key}`}>
            <Input id={`m-${r.key}`} type="number" min={1} max={MAX_METERS} step={1} required value={r.meters} onChange={(e) => setReel(r.key, { meters: e.target.value })} />
            {!whole(r.meters, MAX_METERS) && <p className="text-xs text-destructive">1 to {MAX_METERS.toLocaleString()} m.</p>}
          </Field>
          <Field label="Serial (optional)" htmlFor={`rs-${r.key}`}>
            <Input id={`rs-${r.key}`} maxLength={100} value={r.serialNo} onChange={(e) => setReel(r.key, { serialNo: e.target.value })} className="font-mono" />
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 self-end sm:mb-0.5"
            aria-label={`Remove reel ${r.reelNo || n + 1}`}
            disabled={item.reels.length === 1}
            onClick={() => update(item.key, (x) => ({ ...x, reels: x.reels.filter((y) => y.key !== r.key) }))}
          >
            <X />
          </Button>
        </div>
      ))}
      {item.reels.length > MAX_REELS && <p className="text-sm text-destructive">At most {MAX_REELS} reels per material.</p>}
      <Button type="button" variant="outline" size="sm" onClick={() => update(item.key, (x) => ({ ...x, reels: [...x.reels, newReel()] }))}>
        <Plus /> Add reel
      </Button>
    </div>
  );
}
