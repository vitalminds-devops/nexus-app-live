"use client";

import { LOCATION_TYPE_LABEL, LOCATION_TYPES, MATERIAL_KIND_LABEL, SERIAL_STATUS_LABEL, USAGE_STATUSES, type SarMaterialOption, type SarView, type SerialStatus } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ScanBarcode, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption, NativeSelectOptGroup } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Qty } from "@/components/warehouse/list-parts";
import { invalidateUsage, UndoUsageDialog } from "@/components/warehouse/undo-usage";
import { api, ApiError } from "@/lib/api";
import { dateTime, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { JobOrderDetail } from "@/lib/types";
import { useRefs, useWarehouseQuery, type Balance, type Reel, type Usage } from "@/lib/warehouse";

// API limit (CreateUsageDto).
const MAX_ITEMS = 100;

/** `GET /job-orders/:id/dispatches`, only what picks the default location: the crew of the latest attempt. */
interface DispatchCrew {
  id: string;
  crew: { id: string; name: string; stockLocationId: string | null } | null;
}

/** `POST /serials/lookup` row. */
interface Found {
  id: string;
  serialNo: string;
  materialId: string;
  locationId: string | null;
  status: SerialStatus;
}

interface Unit {
  serialNo: string;
  /** undefined while looking up; null when no unit of this material has the number. */
  found?: Found | null;
  /** The customer's unit this one replaces (sent as oldSerialId). */
  old?: { serialNo: string; found?: Found | null };
}

interface Line {
  key: string;
  materialId: string;
  units: Unit[];
  reelId: string;
  reportedReelNo?: string;
  reportedMaterial?: SarMaterialOption;
  meters: string;
  quantity: string;
}

/** One `items` entry of CreateUsageDto. */
type UsageItem = { materialId: string; serialId?: string; oldSerialId?: string; reelId?: string; meters?: number; quantity?: number };
type Refs = ReturnType<typeof useRefs>;
type Update = (key: string, fn: (line: Line) => Line) => void;

const lower = (s: string) => s.toLowerCase();
const whole = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= Number.MAX_SAFE_INTEGER;
let seq = 0;
const nextKey = () => String(++seq);

/** Why a scanned unit can't be used from `locationId`; null when it can. Same order as the server's check. */
function unitProblem(u: Unit, locationId: string, refs: Refs): { text: string; tone: "danger" | "warning" } | null {
  if (u.found === null) return { text: "Not found", tone: "danger" };
  if (!u.found) return null;
  if (u.found.status === "INSTALLED") return { text: SERIAL_STATUS_LABEL.INSTALLED, tone: "warning" };
  if (u.found.locationId !== locationId) return { text: `At ${refs.locations.get(u.found.locationId ?? "")?.name ?? "another location"}`, tone: "warning" };
  if (u.found.status !== "GOOD") return { text: `${SERIAL_STATUS_LABEL[u.found.status]}, not good`, tone: "warning" };
  return null;
}

/** The replaced unit must be installed; the server also checks it is this customer's. */
function oldProblem(old: NonNullable<Unit["old"]>): string | null {
  if (old.found === null) return "Not found";
  if (old.found && old.found.status !== "INSTALLED") return `${SERIAL_STATUS_LABEL[old.found.status]}, not installed`;
  return null;
}

/**
 * Materials on one job order (Inventory W7): what the live usage took and from where, or a button to encode it once
 * the job order is installed, activated or resolved. Undo returns the items and reopens encoding.
 */
export function JobOrderMaterials({ jo }: { jo: JobOrderDetail }) {
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [encoding, setEncoding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const readable = can(me, "USAGE", "R");
  const usages = useQuery({ queryKey: ["job-order", jo.id, "usage"], queryFn: () => api<Usage[]>("GET", `/job-orders/${jo.id}/usage`), enabled: readable });
  const open = (USAGE_STATUSES as readonly string[]).includes(jo.status);

  if (!readable) return null;
  const live = usages.data?.find((u) => !u.reversedAt);
  const undone = usages.data?.filter((u) => u.reversedAt).at(-1);
  // Nothing to show before the install, unless something was encoded then undone.
  if (!open && usages.data && !usages.data.length) return null;

  return (
    <section>
      <h3 ref={heading} tabIndex={-1} className="mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Materials</h3>
      {usages.isError ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {usages.error instanceof Error ? usages.error.message : "Could not load the materials."}
          <Button variant="outline" size="sm" onClick={() => void usages.refetch()}>
            Retry
          </Button>
        </p>
      ) : !usages.data ? (
        <Skeleton className="h-16 w-full" />
      ) : live ? (
        <div className="space-y-4">
          <ul className="divide-y text-sm">
            {live.lines.map((l) =>
              l.type === "PULL_OUT" ? (
                <li key={l.id} className="py-2.5 text-muted-foreground">
                  Replaced <span className="font-mono text-[13px]">{l.serial?.serialNo ?? "—"}</span>, returned as defective
                </li>
              ) : (
                <li key={l.id} className="flex justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="font-medium">{l.material.code}</div>
                    {(l.serial || l.reel) && <div className="truncate font-mono text-[13px] text-muted-foreground">{l.serial?.serialNo ?? l.reel?.reelNo}</div>}
                  </div>
                  <div className="shrink-0 font-medium tabular-nums">
                    <Qty n={Math.abs(l.quantity)} unit={l.material.unit.name} />
                  </div>
                </li>
              ),
            )}
          </ul>
          <p className="text-xs text-muted-foreground">
            From {live.location.name} · encoded by {fullName(live.createdBy)}, {dateTime(live.createdAt, tz)}
          </p>
          {live.remarks && <p className="rounded-md bg-muted px-3 py-2 text-sm">{live.remarks}</p>}
          {can(me, "USAGE", "U") && (
            <UndoUsageDialog usage={live} focusAfterSuccess={heading}>
              <Button variant="outline" size="sm" className="text-destructive hover:text-destructive">Undo usage</Button>
            </UndoUsageDialog>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{open ? "No materials encoded yet." : "No materials encoded."}</p>
          {undone && (
            <p className="text-xs text-muted-foreground">
              Earlier usage undone by {undone.reversedBy ? fullName(undone.reversedBy) : "—"}, {dateTime(undone.reversedAt, tz)}
              {undone.reversalReason && `: ${undone.reversalReason}`}
            </p>
          )}
          {open && can(me, "USAGE", "C") && (
            <Button size="sm" onClick={() => setEncoding(true)}>
              <Plus /> Encode materials
            </Button>
          )}
        </div>
      )}
      {encoding && <EncodeUsageDialog jo={jo} onClose={() => setEncoding(false)} />}
    </section>
  );
}

function EncodeUsageDialog({ jo, onClose }: { jo: JobOrderDetail; onClose: () => void }) {
  const me = useMe();
  const { tenantId } = useSession();
  const canReadSar = can(me, "TECHNICIAN_PORTAL", "R");
  const prefill = useQuery({
    queryKey: ["usage-sar-prefill", jo.id, tenantId],
    queryFn: () => loadSarUsage(jo.id, tenantId),
    enabled: canReadSar,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });
  const loading = canReadSar && !prefill.isFetchedAfterMount;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Encode materials</DialogTitle>
          <DialogDescription>{jo.joNumber} · {fullName(jo.customer)}</DialogDescription>
        </DialogHeader>
        {loading ? <p role="status" className="text-sm text-muted-foreground">Checking for signed SAR materials…</p> : (
          <EncodeUsageForm jo={jo} onClose={onClose} prefill={canReadSar ? prefill.data : undefined} prefillFailed={prefill.isError} />
        )}
      </DialogContent>
    </Dialog>
  );
}

async function loadSarUsage(jobOrderId: string, tenantId: string | null) {
  const { report } = await api<SarView>("GET", `/job-orders/${jobOrderId}/sar`);
  if (!report?.materials.length) return null;

  const serialNos = [...new Set(report.materials.flatMap((row) => [row.newSerial, row.oldSerial])
    .filter((serial): serial is string => !!serial && serial.length <= 100))];
  const found = new Map<string, Found>();
  let serialCheckFailed = false;
  if (serialNos.length) {
    try {
      const result = await api<{ found: Found[] }>("POST", "/serials/lookup", { serialNos, tenantId: tenantId ?? undefined });
      for (const unit of result.found) found.set(`${unit.materialId}/${lower(unit.serialNo)}`, unit);
    } catch {
      serialCheckFailed = true;
    }
  }

  const lines: Line[] = [];
  const serialized = new Map<string, Line>();
  for (const row of report.materials) {
    const existing = serialized.get(row.materialId);
    const line: Line = existing ?? {
      key: nextKey(), materialId: row.materialId, reportedMaterial: row.material,
      units: [], reelId: "", reportedReelNo: row.reelNumber,
      meters: row.material.kind === "REEL" ? String(row.quantity) : "",
      quantity: row.material.kind === "BULK" ? String(row.quantity) : "",
    };
    if (!existing) lines.push(line);
    if (row.material.kind === "SERIALIZED") {
      serialized.set(row.materialId, line);
      if (row.newSerial) line.units.push({
        serialNo: row.newSerial,
        found: found.get(`${row.materialId}/${lower(row.newSerial)}`) ?? null,
        old: row.oldSerial ? { serialNo: row.oldSerial, found: found.get(`${row.oldMaterialId}/${lower(row.oldSerial)}`) ?? null } : undefined,
      });
    }
  }
  return { number: report.number, lines, serialCheckFailed };
}

function EncodeUsageForm({ jo, onClose, prefill, prefillFailed }: {
  jo: JobOrderDetail;
  onClose: () => void;
  prefill?: Awaited<ReturnType<typeof loadSarUsage>>;
  prefillFailed: boolean;
}) {
  const refs = useRefs();
  const qc = useQueryClient();
  const dispatches = useQuery({ queryKey: ["job-order", jo.id, "dispatches"], queryFn: () => api<DispatchCrew[]>("GET", `/job-orders/${jo.id}/dispatches`) });
  const crew = dispatches.data?.at(-1)?.crew;
  const [picked, setPicked] = useState<string | null>(null);
  // The crew's stock location until the user picks another (the server's default too).
  const locationId = picked ?? crew?.stockLocationId ?? "";
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<Line[]>(() => prefill?.lines ?? []);
  const update = useCallback<Update>((key, fn) => setLines((xs) => xs.map((x) => (x.key === key ? fn(x) : x))), []);

  const kindOf = (l: Line) => refs.materials.get(l.materialId)?.kind;
  const items = lines.flatMap((l): UsageItem[] => {
    const kind = kindOf(l);
    if (kind === "SERIALIZED") return l.units.map((u) => ({ materialId: l.materialId, serialId: u.found?.id, oldSerialId: u.old?.found?.id }));
    if (kind === "REEL") return [{ materialId: l.materialId, reelId: l.reelId, meters: Number(l.meters) }];
    return [{ materialId: l.materialId, quantity: Number(l.quantity) }];
  });
  const lineValid = (l: Line) => {
    const material = refs.materials.get(l.materialId);
    if (!material?.isActive || (l.reportedMaterial && l.reportedMaterial.kind !== material.kind)) return false;
    const { kind } = material;
    if (kind === "SERIALIZED") return l.units.length > 0 && l.units.every((u) => u.found && !unitProblem(u, locationId, refs) && (!u.old || (u.old.found && !oldProblem(u.old))));
    if (kind === "REEL") return !!l.reelId && whole(l.meters);
    return whole(l.quantity);
  };
  // First thing standing between the user and Save, said next to the button.
  const blocker = !locationId
    ? "Pick where the materials came from to save."
    : lines.length === 0
      ? "Add a material to save."
      : items.length > MAX_ITEMS
        ? `Keep it to ${MAX_ITEMS} items to save.`
        : !lines.every(lineValid)
          ? "Fix or remove the items marked above to save."
          : null;

  const save = useMutation({
    mutationFn: () => api("POST", `/job-orders/${jo.id}/usage`, { locationId, remarks: remarks.trim() || undefined, items }),
    onSuccess: () => {
      invalidateUsage(qc, jo.id);
      toast.success(`Materials encoded for ${jo.joNumber}`);
      onClose();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!blocker) save.mutate();
  };
  const addLine = (materialId: string) => setLines((xs) => [...xs, { key: nextKey(), materialId, units: [], reelId: "", meters: "", quantity: "" }]);
  // One line per serialized or bulk material; a second reel of the same material is its own line.
  const taken = new Set(lines.filter((l) => kindOf(l) !== "REEL").map((l) => l.materialId));
  const active = refs.locationList.filter((l) => l.isActive || l.id === locationId);

  return (
    <>
        {/* Scanners end every read with Enter: never let one submit the form from a text field. */}
        <form id="usage-form" onSubmit={submit} onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()} className="space-y-5">
          {prefillFailed && <p role="status" className="text-sm text-muted-foreground">Could not load signed SAR materials. You can enter the materials manually.</p>}
          {prefill && <p className="text-sm text-muted-foreground">Prefilled from {prefill.number}. Review the materials before encoding.</p>}
          {prefill?.serialCheckFailed && <p role="status" className="text-sm text-muted-foreground">Could not check the SAR serials. Remove and scan them again before saving.</p>}
          {save.isError && (
            <Alert variant="destructive">
              <AlertDescription>{save.error instanceof ApiError ? save.error.message : "Could not encode the materials."}</AlertDescription>
            </Alert>
          )}
          <Field label="Taken from" htmlFor="usage-location">
            {dispatches.isPending || refs.isPending ? (
              <Skeleton className="h-9 w-full" />
            ) : (
              <NativeSelect id="usage-location" required value={locationId} onChange={(e) => {
                setPicked(e.target.value);
                setLines((current) => current.map((line) => line.reelId ? { ...line, reelId: "" } : line));
              }} className="w-full!">
                <NativeSelectOption value="">Select a location</NativeSelectOption>
                {/* Crews first: materials are usually drawn from the crew's stock. */}
                {(["CREW", ...LOCATION_TYPES.filter((t) => t !== "CREW")] as const).map((t) => (
                  <NativeSelectOptGroup key={t} label={LOCATION_TYPE_LABEL[t]}>
                    {active
                      .filter((l) => l.type === t)
                      .map((l) => (
                        <NativeSelectOption key={l.id} value={l.id}>
                          {l.name}
                        </NativeSelectOption>
                      ))}
                  </NativeSelectOptGroup>
                ))}
              </NativeSelect>
            )}
            {crew && !crew.stockLocationId && <p className="text-xs text-muted-foreground">{crew.name} has no stock location. Pick where the materials came from.</p>}
          </Field>

          <div className="space-y-3">
            {lines.map((l) => {
              const m = refs.materials.get(l.materialId);
              if (!m?.isActive || (l.reportedMaterial && l.reportedMaterial.kind !== m.kind)) {
                if (refs.isPending) return <Skeleton key={l.key} className="h-16 w-full" />;
                const code = l.reportedMaterial?.code ?? m?.code ?? "material";
                return <div key={l.key} className="flex items-center justify-between gap-2 rounded-lg border p-4">
                  <p className="text-sm text-destructive">{code} is unavailable for usage. Remove the line to continue.</p>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${code}`} onClick={() => setLines((xs) => xs.filter((x) => x.key !== l.key))}><X /></Button>
                </div>;
              }
              const unit = refs.units.get(m.unitId)?.name ?? "";
              return (
                <div key={l.key} className="space-y-3 rounded-lg border p-4">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{m.code}</div>
                      <div className="truncate text-xs text-muted-foreground">{m.description}</div>
                    </div>
                    <StatusBadge tone="neutral">{MATERIAL_KIND_LABEL[m.kind]}</StatusBadge>
                    <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Remove ${m.code}`} onClick={() => setLines((xs) => xs.filter((x) => x.key !== l.key))}>
                      <X />
                    </Button>
                  </div>
                  {m.kind === "SERIALIZED" ? (
                    <SerialLine line={l} code={m.code} locationId={locationId} refs={refs} update={update} />
                  ) : m.kind === "REEL" ? (
                    <ReelLine line={l} locationId={locationId} locationName={refs.locations.get(locationId)?.name} update={update} />
                  ) : (
                    <BulkLine line={l} unit={unit} locationId={locationId} update={update} />
                  )}
                </div>
              );
            })}
            <NativeSelect aria-label="Add material" value="" onChange={(e) => e.target.value && addLine(e.target.value)} className="w-full! sm:max-w-sm">
              <NativeSelectOption value="">Add material</NativeSelectOption>
              {refs.materialList
                .filter((m) => m.isActive && !taken.has(m.id))
                .map((m) => (
                  <NativeSelectOption key={m.id} value={m.id}>
                    {m.code} · {m.description}
                  </NativeSelectOption>
                ))}
            </NativeSelect>
          </div>

          <Field label="Remarks (optional)" htmlFor="usage-remarks">
            <Textarea id="usage-remarks" rows={2} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </Field>
        </form>
        <DialogFooter className="items-center">
          {blocker && (
            <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
              {blocker}
            </p>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="usage-form" disabled={!!blocker || save.isPending}>
            {save.isPending ? "Saving…" : "Encode materials"}
          </Button>
        </DialogFooter>
    </>
  );
}

/** Looks up one serial number; resolves null when there is no such unit (under `materialId` when given). */
function useLookup() {
  const { tenantId } = useSession();
  return (serialNo: string, materialId?: string) =>
    api<{ found: Found[] }>("POST", "/serials/lookup", { serialNos: [serialNo], materialId, tenantId: tenantId ?? undefined }).then((r) => r.found[0] ?? null);
}

/** Scanned units of one serialized material, each checked against the location; a unit may replace the customer's old one. */
function SerialLine({ line, code, locationId, refs, update }: { line: Line; code: string; locationId: string; refs: Refs; update: Update }) {
  const lookup = useLookup();
  const [scan, setScan] = useState("");
  const [twice, setTwice] = useState("");
  const setUnit = (serialNo: string, fn: (u: Unit) => Unit) => update(line.key, (x) => ({ ...x, units: x.units.map((u) => (lower(u.serialNo) === lower(serialNo) ? fn(u) : u)) }));
  const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Could not check the serial");

  const add = () => {
    const serialNo = scan.trim();
    setScan("");
    if (!serialNo) return;
    if (line.units.some((u) => lower(u.serialNo) === lower(serialNo))) return setTwice(serialNo);
    setTwice("");
    update(line.key, (x) => ({ ...x, units: [...x.units, { serialNo }] }));
    lookup(serialNo, line.materialId).then((found) => setUnit(serialNo, (u) => ({ ...u, found })), failed);
  };
  const checkOld = (serialNo: string, old: string) => {
    const value = old.trim();
    setUnit(serialNo, (u) => ({ ...u, old: { serialNo: value } }));
    if (value) lookup(value).then((found) => setUnit(serialNo, (u) => (u.old && lower(u.old.serialNo) === lower(value) ? { ...u, old: { ...u.old, found } } : u)), failed);
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          aria-label={`Scan a ${code} serial`}
          autoFocus
          autoComplete="off"
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Scan or type a serial, then press Enter"
          className="h-10 pl-9 font-mono"
        />
      </div>
      {twice && (
        <p role="status" className="text-sm text-destructive">
          <span className="font-mono text-[13px]">{twice}</span> is already in the list.
        </p>
      )}
      {line.units.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {line.units.map((u) => {
            const problem = unitProblem(u, locationId, refs);
            const bad = u.old && oldProblem(u.old);
            return (
              <li key={lower(u.serialNo)} data-problem={problem || bad ? "" : undefined} className="space-y-2 px-3 py-2 text-sm">
                <div className="flex min-h-8 items-center gap-3">
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]">{u.serialNo}</span>
                  {u.found === undefined ? <span className="text-xs text-muted-foreground">Checking…</span> : problem && <StatusBadge tone={problem.tone}>{problem.text}</StatusBadge>}
                  {!u.old && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setUnit(u.serialNo, (x) => ({ ...x, old: { serialNo: "" } }))}>
                      Replaces a unit
                    </Button>
                  )}
                  <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Remove ${u.serialNo}`} onClick={() => update(line.key, (x) => ({ ...x, units: x.units.filter((y) => y !== u) }))}>
                    <X />
                  </Button>
                </div>
                {u.old && (
                  <div className="flex flex-wrap items-center gap-2 pl-4">
                    <label htmlFor={`old-${line.key}-${u.serialNo}`} className="text-xs text-muted-foreground">
                      Replaces the customer&apos;s
                    </label>
                    <Input
                      id={`old-${line.key}-${u.serialNo}`}
                      autoFocus
                      autoComplete="off"
                      defaultValue={u.old.serialNo}
                      onBlur={(e) => e.target.value.trim() !== u.old?.serialNo && checkOld(u.serialNo, e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && checkOld(u.serialNo, e.currentTarget.value)}
                      placeholder="Old serial"
                      className="h-8 max-w-56 font-mono text-[13px]"
                    />
                    {bad && <StatusBadge tone="warning">{bad}</StatusBadge>}
                    {!u.old.serialNo && <span className="text-xs text-muted-foreground">Required, or remove</span>}
                    <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="No replacement" onClick={() => setUnit(u.serialNo, (x) => ({ ...x, old: undefined }))}>
                      <X />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** One reel at the location and the meters taken from it. */
function ReelLine({ line, locationId, locationName, update }: { line: Line; locationId: string; locationName?: string; update: Update }) {
  const reels = useWarehouseQuery<Reel[]>("/reels", { materialId: line.materialId, locationId }, !!locationId);
  const reel = reels.data?.find((r) => r.id === line.reelId);
  const reported = reels.data?.find((r) => line.reportedReelNo && lower(r.reelNo) === lower(line.reportedReelNo));
  const selectedId = line.reportedReelNo ? (reported?.id ?? "") : (reel?.id ?? "");
  useEffect(() => {
    if (reels.data && line.reelId !== selectedId) update(line.key, (x) => ({ ...x, reelId: selectedId }));
  }, [reels.data, line.reelId, line.key, selectedId, update]);

  if (!locationId) return <p className="text-sm text-muted-foreground">Pick where the materials came from to see its reels.</p>;
  if (!reels.data) return <Skeleton className="h-9 w-full" />;
  if (!reels.data.length && !line.reportedReelNo) return <p className="text-sm text-muted-foreground">No reels of this material at {locationName ?? "this location"}.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Reel" htmlFor={`reel-${line.key}`}>
        <NativeSelect id={`reel-${line.key}`} required value={selectedId} onChange={(e) => update(line.key, (x) => ({ ...x, reelId: e.target.value, reportedReelNo: undefined }))} className="w-full! font-mono">
          <NativeSelectOption value="">Select a reel</NativeSelectOption>
          {reels.data.map((r) => (
            <NativeSelectOption key={r.id} value={r.id}>
              {r.reelNo} · {r.remainingMeters} m left
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {line.reportedReelNo && !reported && <p className="text-xs text-warning">SAR reel {line.reportedReelNo} is unavailable at {locationName ?? "this location"}.</p>}
      </Field>
      <Field label="Meters used" htmlFor={`meters-${line.key}`}>
        <Input id={`meters-${line.key}`} type="number" min={1} step={1} required value={line.meters} onChange={(e) => update(line.key, (x) => ({ ...x, meters: e.target.value }))} />
        {line.meters !== "" && !whole(line.meters) && <p className="text-xs text-destructive">Enter a whole number of 1 or more.</p>}
        {reel && whole(line.meters) && Number(line.meters) > reel.remainingMeters && <p className="text-xs text-warning">More than the {reel.remainingMeters} m left on this reel.</p>}
      </Field>
    </div>
  );
}

function BulkLine({ line, unit, locationId, update }: { line: Line; unit: string; locationId: string; update: Update }) {
  const balances = useWarehouseQuery<Balance[]>("/stock/balances", { materialId: line.materialId, locationId }, !!locationId);
  const available = balances.data?.[0]?.quantity ?? 0; // no balance row means none there
  return (
    <Field label={`Quantity${unit ? ` (${unit})` : ""}`} htmlFor={`qty-${line.key}`} className="max-w-64">
      <Input id={`qty-${line.key}`} type="number" min={1} step={1} required value={line.quantity} onChange={(e) => update(line.key, (x) => ({ ...x, quantity: e.target.value }))} />
      {line.quantity !== "" && !whole(line.quantity) && <p className="text-xs text-destructive">Enter a whole number of 1 or more.</p>}
      {locationId && balances.data && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Available: {available} {unit}
        </p>
      )}
      {balances.data && whole(line.quantity) && Number(line.quantity) > available && <p className="text-xs text-warning">More than the {available} {unit} available.</p>}
    </Field>
  );
}
