"use client";

import { LOCATION_TYPE_LABEL, LOCATION_TYPES, MATERIAL_KIND_LABEL, SERIAL_STATUS_LABEL, type SerialStatus, type TransferRejection } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ScanBarcode, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { DetailHeader } from "@/components/detail-header";
import { StatusBadge } from "@/components/status-badge";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { NewFooter, PageTabs } from "@/components/warehouse/detail-parts";
import { InlineError } from "@/components/warehouse/list-parts";
import { SerialEntry, type SerialRow } from "@/components/warehouse/serial-entry";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { rejections, useRefs, useWarehouseQuery, type Balance, type Reel } from "@/lib/warehouse";

// API limits (CreateTransferDto).
const MAX_ITEMS = 200;
const MAX_SERIALS = 2000;
const MAX_REELS = 500;

interface ReelPick {
  reelNo: string;
  problem?: string;
  tone?: SerialRow["tone"];
}

interface Item {
  key: string;
  /** Empty for a serialized line scanned before its material was picked. */
  materialId: string;
  serials: SerialRow[];
  /** The `checkKey` the last lookup answered for. */
  checked: string;
  reels: ReelPick[];
  quantity: string;
}

interface Found {
  id: string;
  serialNo: string;
  materialId: string;
  locationId: string | null;
  status: SerialStatus;
}

type Refs = ReturnType<typeof useRefs>;
type Update = (key: string, fn: (item: Item) => Item) => void;

// serial_no and reel_no are citext: compare lowercased.
const lower = (s: string) => s.toLowerCase();
const checkKey = (i: Item, from: string) => [from, i.materialId, ...i.serials.map((r) => lower(r.serialNo))].join("\n");
const needsCheck = (i: Item, from: string) => !!from && i.serials.length > 0 && i.serials.length <= MAX_SERIALS && i.checked !== checkKey(i, from);
let seq = 0;
const nextKey = () => String(++seq);
const whole = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= Number.MAX_SAFE_INTEGER;
const list = new Intl.ListFormat("en", { type: "conjunction" });

type Problem = Pick<SerialRow, "problem" | "tone">;

/** Why one looked-up unit can't leave `from`; empty when it can. Same order as the server's check. */
function problemOf(hit: Found | undefined, from: string, refs: Refs): Problem {
  if (!hit) return { problem: "Not found", tone: "danger" };
  if (hit.locationId && hit.locationId !== from) return { problem: `At ${refs.locations.get(hit.locationId)?.name ?? "another location"}`, tone: "warning" };
  if (hit.status === "INSTALLED") return { problem: SERIAL_STATUS_LABEL.INSTALLED, tone: "warning" };
  if (hit.status !== "GOOD") return { problem: `${SERIAL_STATUS_LABEL[hit.status]}, not good`, tone: "warning" };
  return {};
}

/** Marks each row from the lookup. A line without a material takes the one material every match shares. */
function applyLookup(item: Item, found: Found[], from: string, refs: Refs): Item {
  const materials = new Set(found.map((f) => f.materialId));
  if (!item.materialId && materials.size === 1) return { ...item, materialId: [...materials][0] }; // re-checked under it
  const hits = new Map<string, Found[]>(); // not Map.groupBy: Safari < 17.4 lacks it
  for (const f of found) hits.set(lower(f.serialNo), [...(hits.get(lower(f.serialNo)) ?? []), f]);
  return {
    ...item,
    serials: item.serials.map(({ serialNo }) => {
      const all = hits.get(lower(serialNo)) ?? [];
      const code = (id: string) => refs.materials.get(id)?.code ?? "another material";
      // A line with a material only takes units of it; a hit under another one is named, not used.
      const mine = item.materialId ? all.filter((f) => f.materialId === item.materialId) : all;
      if (item.materialId && !mine.length && all.length) return { serialNo, problem: `Under ${list.format([...new Set(all.map((f) => code(f.materialId)))])}`, tone: "warning" };
      const codes = [...new Set(mine.map((f) => f.materialId))].map(code);
      if (codes.length > 1) return { serialNo, problem: `Pick the material: this number exists under ${list.format(codes)}`, tone: "warning" };
      return { serialNo, serialId: mine[0]?.id, ...problemOf(mine[0], from, refs) };
    }),
  };
}

/** Serials of `extra` not already in `into`, compared case-insensitively. */
const without = (into: SerialRow[], extra: SerialRow[]) => {
  const seen = new Set(into.map((r) => lower(r.serialNo)));
  return extra.filter((r) => !seen.has(lower(r.serialNo)));
};

/**
 * When line `key` now has a material another line already holds, its serials join that line and it goes away,
 * so no serial is sent in two items (the second would be refused as already moved).
 */
function absorb(xs: Item[], key: string): Item[] {
  const line = xs.find((x) => x.key === key);
  const other = line?.materialId ? xs.find((x) => x.key !== key && x.materialId === line.materialId) : undefined;
  if (!line || !other) return xs;
  return xs.flatMap((x) => (x === line ? [] : x === other ? [{ ...x, serials: [...without(x.serials, line.serials), ...x.serials] }] : [x]));
}

function rejectionProblem(r: TransferRejection, refs: Refs): Problem {
  if (r.reason === "NOT_FOUND") return { problem: "Not found", tone: "danger" };
  if (r.reason === "NOT_GOOD") return { problem: "Not good", tone: "warning" };
  // WRONG_LOCATION without a location: the unit is installed at a customer.
  return { problem: r.locationId ? `At ${refs.locations.get(r.locationId)?.name ?? "another location"}` : SERIAL_STATUS_LABEL.INSTALLED, tone: "warning" };
}

export default function NewTransferPage() {
  const refs = useRefs();
  const router = useRouter();
  const qc = useQueryClient();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  // Repeated submits before the next render must not move the stock twice.
  const saving = useRef(false);
  const update = useCallback<Update>((key, fn) => setItems((xs) => absorb(xs.map((x) => (x.key === key ? fn(x) : x)), key)), []);

  const kindOf = (i: Item) => (i.materialId ? refs.materials.get(i.materialId)?.kind : "SERIALIZED");
  const itemValid = (i: Item) => {
    const kind = kindOf(i);
    if (kind === "SERIALIZED") return !!i.materialId && i.serials.length > 0 && i.serials.length <= MAX_SERIALS;
    if (kind === "REEL") return i.reels.length > 0 && i.reels.length <= MAX_REELS;
    return whole(i.quantity);
  };
  // First thing standing between the user and Save, said next to the button.
  const blocker = !from
    ? "Pick where the stock comes from to save."
    : !to || from === to
      ? "Pick where the stock goes to save."
      : !remarks.trim()
        ? "Add remarks to save."
        : items.length === 0
          ? "Add a material to save."
          : items.length > MAX_ITEMS
            ? `Keep it to ${MAX_ITEMS} materials to save.`
            : !items.every(itemValid)
              ? "Give every material its serials, reels or quantity to save."
              : null;
  const valid = !blocker;

  // Final guard: one item per material, so a serial is never sent twice.
  const merged = () => {
    const byMaterial = new Map<string, Item>();
    for (const i of items) {
      const prev = byMaterial.get(i.materialId);
      byMaterial.set(i.materialId, prev ? { ...prev, serials: [...prev.serials, ...without(prev.serials, i.serials)] } : i);
    }
    return [...byMaterial.values()];
  };

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string }>("POST", "/transfers", {
        fromLocationId: from,
        toLocationId: to,
        remarks: remarks.trim(),
        items: merged().map((i) => {
          const kind = kindOf(i);
          if (kind === "SERIALIZED") return { materialId: i.materialId, serialNos: i.serials.map((r) => r.serialNo) };
          if (kind === "REEL") return { materialId: i.materialId, reelNos: i.reels.map((r) => r.reelNo) };
          return { materialId: i.materialId, quantity: Number(i.quantity) };
        }),
      }),
    onSuccess: (t) => {
      for (const path of ["/stock/summary", "/stock/balances", "/stock/movements", "/serials", "/reels", "/transfers"]) void qc.invalidateQueries({ queryKey: [path] });
      // cacheComponents keeps this page alive after navigating away; start the next transfer empty.
      setFrom("");
      setTo("");
      setRemarks("");
      setItems([]);
      toast.success("Transfer saved");
      router.push(`/warehouse/transfers/${t.id}`);
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : "Could not save the transfer");
      const bad = new Map(rejections(e).map((r) => [lower(r.value), rejectionProblem(r, refs)]));
      if (!bad.size) return;
      // Only the rejected rows change; every other row keeps its state.
      const mark = <T extends Problem>(row: T, no: string): T => (bad.has(lower(no)) ? { ...row, ...bad.get(lower(no)) } : row);
      setItems((xs) => xs.map((x) => ({ ...x, serials: x.serials.map((r) => mark(r, r.serialNo)), reels: x.reels.map((r) => mark(r, r.reelNo)) })));
      setTimeout(() => document.querySelector("[data-problem]")?.scrollIntoView({ block: "nearest" }));
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || saving.current) return;
    saving.current = true;
    save.mutate();
  };
  const changeFrom = (id: string) => {
    setFrom(id);
    if (id === to) setTo("");
    setItems((xs) => xs.map((x) => ({ ...x, reels: [] }))); // reels are picked from the source's list
  };
  const addItem = (materialId: string) => setItems((xs) => [...xs, { key: nextKey(), materialId, serials: [], checked: "", reels: [], quantity: "" }]);
  const picked = new Set(items.map((i) => i.materialId));
  const active = refs.locationList.filter((l) => l.isActive);
  // Crews first when stock leaves a warehouse: that is the usual issue to a crew.
  const toTypes = refs.locations.get(from)?.type === "WAREHOUSE" ? (["CREW", "WAREHOUSE", "OTHER"] as const) : LOCATION_TYPES;

  const [tab, setTab] = useState("route");
  const routeValid = !!from && !!to && from !== to;

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Transfers", href: "/warehouse/transfers" }, { label: "New transfer" }]}
        title="New transfer"
        meta={["Move stock from one location to another by scanning what leaves."]}
      />
      {/* Scanners end every read with Enter: never let one submit the form from a text field. */}
      <form onSubmit={submit} onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()} className="max-w-4xl">
        <PageTabs
          label="New transfer steps"
          value={tab}
          onValueChange={setTab}
          tabs={[
            {
              value: "route",
              label: "Route",
              content: (
                <Card className="gap-4 p-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="From (required)" htmlFor="tr-from">
                      <Select value={from} onValueChange={changeFrom}>
                        <SelectTrigger id="tr-from" className="w-full">
                          <SelectValue placeholder="Select a location" />
                        </SelectTrigger>
                        <SelectContent>
                          {LOCATION_TYPES.map((t) => (
                          <SelectGroup key={t}>
                            <SelectLabel>{LOCATION_TYPE_LABEL[t]}</SelectLabel>
                            {active
                              .filter((l) => l.type === t)
                              .map((l) => (
                                <SelectItem key={l.id} value={l.id}>
                                  {l.name}
                                </SelectItem>
                              ))}
                          </SelectGroup>
                        ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="To (required)" htmlFor="tr-to">
                      <Select value={to} onValueChange={setTo}>
                        <SelectTrigger id="tr-to" className="w-full">
                          <SelectValue placeholder="Select a location" />
                        </SelectTrigger>
                        <SelectContent>
                          {toTypes.map((t) => (
                          <SelectGroup key={t}>
                            <SelectLabel>{LOCATION_TYPE_LABEL[t]}</SelectLabel>
                            {active
                              .filter((l) => l.type === t && l.id !== from)
                              .map((l) => (
                                <SelectItem key={l.id} value={l.id}>
                                  {l.name}
                                </SelectItem>
                              ))}
                          </SelectGroup>
                        ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    {!!from && from === to && (
                      <p role="alert" className="text-sm text-destructive sm:col-span-2">From and To must be different locations.</p>
                    )}
                    {/* The API requires remarks on a transfer. */}
                    <Field label="Remarks (required)" htmlFor="tr-remarks" className="sm:col-span-2">
                      <Textarea id="tr-remarks" rows={2} required maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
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
                    const unit = m ? (refs.units.get(m.unitId)?.name ?? "") : "";
                    return (
                      <div key={i.key} className="space-y-4 rounded-lg border p-4">
                        <div className="flex items-start gap-3">
                          {m ? (
                            <>
                              <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium">{m.code.slice(0, 2).toUpperCase()}</div>
                              <div className="min-w-0 flex-1">
                                <div className="font-medium">{m.code}</div>
                                <div className="truncate text-xs text-muted-foreground">{m.description}</div>
                              </div>
                              <StatusBadge tone="neutral">{MATERIAL_KIND_LABEL[m.kind]}</StatusBadge>
                            </>
                          ) : (
                            <Select value="" onValueChange={(v) => update(i.key, (x) => ({ ...x, materialId: v }))}>
                              <SelectTrigger aria-label="Material" className="flex-1 sm:max-w-sm">
                                <SelectValue placeholder="Pick the material, or scan to find it" />
                              </SelectTrigger>
                              <SelectContent>
                                {refs.materialList
                                  .filter((x) => x.isActive && x.kind === "SERIALIZED" && !picked.has(x.id))
                                  .map((x) => (
                                    <SelectItem key={x.id} value={x.id}>
                                      {x.code} · {x.description}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          )}
                          <Button type="button" variant="ghost" size="icon" className="ml-auto size-8 shrink-0" aria-label={`Remove ${m?.code ?? "item"}`} onClick={() => setItems((xs) => xs.filter((x) => x.key !== i.key))}>
                            <X />
                          </Button>
                        </div>
                        {kindOf(i) === "SERIALIZED" ? (
                          <SerialItem item={i} label={m ? `${m.code} serials` : "Serials"} from={from} refs={refs} update={update} />
                        ) : m?.kind === "REEL" ? (
                          <ReelItem item={i} from={from} fromName={refs.locations.get(from)?.name} update={update} />
                        ) : (
                          <BulkItem item={i} unit={unit} from={from} update={update} />
                        )}
                      </div>
                    );
                  })}
                  {items.length < MAX_ITEMS ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Select value="" onValueChange={(v) => v && addItem(v)}>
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
                      <Button type="button" variant="outline" onClick={() => addItem("")}>
                        <ScanBarcode /> Scan serials
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">A transfer holds at most {MAX_ITEMS} materials. Save this one and start another.</p>
                  )}
                  {items.length === 0 && <p className="text-sm text-muted-foreground">Add at least one material to move.</p>}
                </Card>
              ),
            },
          ]}
        />
        {tab === "route" ? (
          <NewFooter key="next" hint={routeValid ? "Ready for the items." : "Next is enabled once From and To are chosen and different."} cancelHref="/warehouse/transfers" label="Next: Items" disabled={!routeValid} onClick={() => setTab("items")} />
        ) : (
          <NewFooter key="save" hint={blocker ?? "Ready to save."} cancelHref="/warehouse/transfers" label={save.isPending ? "Saving…" : "Save transfer"} disabled={!valid || save.isPending} submit />
        )}
      </form>
    </>
  );
}

/** Scanned units of one line, checked at the source 400 ms after each change; misses are looked up anywhere to name where they are. */
function SerialItem({ item, label, from, refs, update }: { item: Item; label: string; from: string; refs: Refs; update: Update }) {
  const { tenantId } = useSession();
  const { key: itemKey, materialId, serials } = item;
  const pending = needsCheck(item, from);
  const key = checkKey(item, from);

  useEffect(() => {
    if (!pending) return;
    let live = true;
    const answer = (fn: (x: Item) => Item) => live && update(itemKey, (x) => (checkKey(x, from) === key ? fn({ ...x, checked: key }) : x));
    const timer = setTimeout(() => {
      const ask = (body: { serialNos: string[]; locationId?: string; materialId?: string }) =>
        api<{ found: Found[]; missing: string[] }>("POST", "/serials/lookup", { ...body, tenantId: tenantId ?? undefined });
      // Misses are looked up under every material, so a unit filed under another one is named.
      ask({ serialNos: serials.map((r) => r.serialNo), locationId: from, materialId: materialId || undefined })
        .then(async (at) => (at.missing.length ? [...at.found, ...(await ask({ serialNos: at.missing })).found] : at.found))
        .then((found) => answer((x) => applyLookup(x, found, from, refs)))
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
  }, [pending, key, serials, itemKey, materialId, from, refs, tenantId, update]);

  return (
    <div className="space-y-2">
      {!from && <p className="text-sm text-muted-foreground">Pick the source location to check these serials.</p>}
      <SerialEntry rows={serials} onChange={(rows) => update(itemKey, (x) => ({ ...x, serials: rows }))} label={label} />
      {serials.length > MAX_SERIALS && <p className="text-sm text-destructive">At most {MAX_SERIALS.toLocaleString()} serials per material. Remove some or move them in another transfer.</p>}
    </div>
  );
}

/** Pick reels from the ones at the source, or scan a reel no. to tick it. */
function ReelItem({ item, from, fromName, update }: { item: Item; from: string; fromName?: string; update: Update }) {
  const reels = useWarehouseQuery<Reel[]>("/reels", { materialId: item.materialId, locationId: from }, !!from);
  const [scan, setScan] = useState("");
  const [miss, setMiss] = useState("");
  const chosen = new Map(item.reels.map((r) => [lower(r.reelNo), r]));
  const toggle = (reelNo: string, on: boolean) =>
    update(item.key, (x) => ({ ...x, reels: on ? [...x.reels, { reelNo }] : x.reels.filter((r) => lower(r.reelNo) !== lower(reelNo)) }));
  const add = () => {
    const hit = reels.data?.find((r) => lower(r.reelNo) === lower(scan.trim()));
    if (hit && !chosen.has(lower(hit.reelNo))) toggle(hit.reelNo, true);
    setMiss(hit ? "" : scan.trim());
    setScan("");
  };
  if (!from) return <p className="text-sm text-muted-foreground">Pick the source location to see its reels.</p>;
  if (reels.isError) return <InlineError error={reels.error} onRetry={() => void reels.refetch()} />;
  if (!reels.data) return <Skeleton className="h-20 w-full" />;
  // Picked reels no longer in the list (moved since) stay visible so their problem shows.
  const gone = item.reels.filter((r) => !reels.data.some((x) => lower(x.reelNo) === lower(r.reelNo)));
  const rows = [...reels.data.map((r) => ({ reelNo: r.reelNo, meters: r.remainingMeters as number | undefined })), ...gone.map((r) => ({ reelNo: r.reelNo, meters: undefined }))];

  return (
    <div className="space-y-3">
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          aria-label="Scan a reel no."
          autoComplete="off"
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && scan.trim() && add()}
          placeholder="Scan or type a reel no., then press Enter"
          className="h-10 pl-9 font-mono"
        />
      </div>
      {miss && (
        <p role="status" className="text-sm text-destructive">
          <span className="font-mono text-[13px]">{miss}</span> is not at {fromName ?? "this location"}.
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No reels of this material at {fromName ?? "this location"}.</p>
      ) : (
        <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border">
          {rows.map((r) => {
            const pick = chosen.get(lower(r.reelNo));
            const id = `reel-${item.key}-${r.reelNo}`;
            return (
              <li key={r.reelNo} data-problem={pick?.problem ? "" : undefined} className="flex min-h-10 items-center gap-3 px-3 py-1 text-sm">
                <Checkbox id={id} checked={!!pick} onCheckedChange={(on) => toggle(r.reelNo, on === true)} />
                <label htmlFor={id} className="min-w-0 flex-1 truncate font-mono text-[13px]">
                  {r.reelNo}
                </label>
                {pick?.problem && <StatusBadge tone={pick.tone ?? "danger"}>{pick.problem}</StatusBadge>}
                {r.meters !== undefined && (
                  <span className="tabular-nums">
                    {r.meters} <span className="text-muted-foreground">m</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {item.reels.length > MAX_REELS && <p className="text-sm text-destructive">At most {MAX_REELS} reels per material.</p>}
    </div>
  );
}

function BulkItem({ item, unit, from, update }: { item: Item; unit: string; from: string; update: Update }) {
  const balances = useWarehouseQuery<Balance[]>("/stock/balances", { materialId: item.materialId, locationId: from }, !!from);
  const available = balances.data?.[0]?.quantity ?? 0; // no balance row means none there
  return (
    <Field label={`Quantity${unit ? ` (${unit})` : ""}`} htmlFor={`qty-${item.key}`} className="max-w-64">
      <Input id={`qty-${item.key}`} type="number" min={1} step={1} required value={item.quantity} onChange={(e) => update(item.key, (x) => ({ ...x, quantity: e.target.value }))} />
      {item.quantity !== "" && !whole(item.quantity) && <p className="text-xs text-destructive">Enter a whole number of 1 or more.</p>}
      {from &&
        (balances.isError ? (
          <InlineError error={balances.error} onRetry={() => void balances.refetch()} />
        ) : balances.data ? (
          <p className="text-xs text-muted-foreground tabular-nums">
            Available: {available} {unit}
          </p>
        ) : (
          <Skeleton className="h-4 w-32" />
        ))}
      {balances.data && whole(item.quantity) && Number(item.quantity) > available && <p className="text-xs text-warning">More than the {available} {unit} available at the source.</p>}
    </Field>
  );
}
