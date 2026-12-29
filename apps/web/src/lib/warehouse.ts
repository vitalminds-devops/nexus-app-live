"use client";

// Warehouse response shapes and data hooks (UI-4). Field names follow the API.
import type { DeliveryReversalBlock, JobOrderType, LocationType, MaterialKind, MovementType, SerialStatus, TransferRejection } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { qs } from "./format";
import { useSession } from "./session";
import type { FileMeta } from "./types";

type Name = { firstName: string; lastName: string };

interface Reference {
  id: string;
  tenantId: string;
  isActive: boolean;
  createdAt: string;
}

export interface Unit extends Reference {
  name: string;
}

export interface Category extends Reference {
  name: string;
}

export interface StockLocation extends Reference {
  name: string;
  type: LocationType;
}

export interface Material extends Reference {
  code: string;
  description: string;
  unitId: string;
  categoryId: string | null;
  unitPrice: string | null;
  kind: MaterialKind;
  /** In the material's own unit; warehouses only. `null`: no level set. */
  reorderLevel: number | null;
}

/** `GET /dashboards/warehouse`: `usage` and `exceptions` are `null` for a role without Usage read. */
export interface Overview {
  from: string;
  to: string;
  lowStock: { materialId: string; code: string; description: string; kind: MaterialKind; unit: string; onHand: number; reorderLevel: number | null; state: "LOW" | "ZERO" }[];
  byLocation: { locationId: string; name: string; type: LocationType; unit: string; quantity: number; materials: number }[];
  usage: { materialId: string; locationId: string; code: string; unit: string; crew: string; used: number }[] | null;
  exceptions: {
    unreceivedPullOuts: { jobOrderId: string; joNumber: string }[];
    swapsMissingProvenance: { usageId: string; jobOrderId: string; joNumber: string; serialNo: string | null }[];
  } | null;
}

export interface Tool extends Reference {
  name: string;
  totalQty: number;
  availableQty: number;
  defectiveQty: number;
}

export interface Serial {
  id: string;
  tenantId: string;
  materialId: string;
  serialNo: string;
  macAddress: string | null;
  status: SerialStatus;
  locationId: string | null;
  customerId: string | null;
  jobOrderId: string | null;
  createdAt: string;
}

export interface Reel {
  id: string;
  tenantId: string;
  materialId: string;
  reelNo: string;
  serialNo: string | null;
  totalMeters: number;
  remainingMeters: number;
  locationId: string;
  createdAt: string;
}

/** A ledger line. Material and location names are joined in the browser from `useRefs()`. */
export interface Movement {
  id: string;
  tenantId: string;
  type: MovementType;
  materialId: string;
  locationId: string;
  quantity: number;
  serialId: string | null;
  reelId: string | null;
  sourceType: string;
  sourceId: string;
  createdAt: string;
  createdById: string;
  serial: { serialNo: string } | null;
  reel: { reelNo: string } | null;
  createdBy: Name;
}

export interface Delivery {
  id: string;
  tenantId: string;
  locationId: string;
  deliveryDate: string;
  mrfNumber: string | null;
  shippingNumber: string | null;
  remarks: string | null;
  createdAt: string;
  createdBy: Name;
  reversal: { id: string } | null;
}

/** `GET /deliveries/:id`: the lines it posted and its documents. */
export interface DeliveryDetail extends Omit<Delivery, "createdBy" | "reversal"> {
  reversal: { reason: string; createdAt: string; createdBy: Name } | null;
  location: { name: string };
  movements: (Omit<Movement, "createdBy"> & { material: { code: string; description: string } })[];
  files: (Omit<FileMeta, "kind"> & { kind: "DELIVERY_DOCUMENT" })[];
}

export interface Transfer {
  id: string;
  tenantId: string;
  fromLocationId: string;
  toLocationId: string;
  remarks: string;
  createdAt: string;
  fromLocation: { name: string };
  toLocation: { name: string };
  createdBy: Name;
}

/** `GET /transfers/:id`: the lines it moved (quantity is positive). */
export interface TransferDetail extends Transfer {
  lines: {
    id: string;
    materialId: string;
    quantity: number;
    material: { code: string; description: string };
    serial: { serialNo: string; macAddress: string | null } | null;
    reel: { reelNo: string } | null;
  }[];
}

export const RECOVERIES_PATH = "/terminated-subscriber-recoveries";

export interface Recovery {
  id: string;
  tenantId: string;
  customerId: string;
  serialId: string;
  locationId: string;
  pulledOutAt: string;
  crewName: string | null;
  napCode: string | null;
  remarks: string | null;
  createdAt: string;
  createdBy: Name;
  customer: { id: string; firstName: string; lastName: string; accountNumber: string | null };
  serial: { serialNo: string };
  location: { name: string };
}

/** `GET /stock/summary`: per active material, usable stock by location type and non-usable serials by status. */
export interface SummaryRow {
  materialId: string;
  code: string;
  description: string;
  kind: MaterialKind;
  usable: { warehouse: number; crew: number; other: number };
  serials: { installed: number; defective: number; pulledOut: number; terminated: number };
}

export interface Balance {
  tenantId: string;
  materialId: string;
  locationId: string;
  quantity: number;
  updatedAt: string;
  material: { code: string; description: string; kind: MaterialKind };
  location: { name: string; type: LocationType };
}

/** `GET /usages`: one job order's encoded usage with its stock lines (USAGE out, PULL_OUT for a replaced modem). */
export interface Usage {
  id: string;
  createdAt: string;
  remarks: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  jobOrder: { id: string; joNumber: string; type: JobOrderType; customer: { firstName: string; lastName: string; accountNumber: string | null } };
  location: { name: string };
  createdBy: Name;
  reversedBy: Name | null;
  lines: {
    id: string;
    type: "USAGE" | "PULL_OUT";
    quantity: number;
    material: { code: string; description: string; unit: { name: string } };
    serial: { serialNo: string } | null;
    reel: { reelNo: string } | null;
  }[];
}

type Params = Record<string, string | number | boolean | null | undefined>;

/**
 * GET on a warehouse read. Sends the tenant screens act on: a SUPER_ADMIN must name it (0004 amendment);
 * for everyone else the API ignores it and uses their own.
 */
export function useWarehouseQuery<T>(path: string, params?: Params, enabled = true) {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: [path, params, tenantId],
    queryFn: () => api<T>("GET", `${path}${qs({ ...params, tenantId })}`),
    enabled: enabled && !!tenantId,
  });
}

const byId = <T extends { id: string }>(rows: T[] | undefined) => new Map((rows ?? []).map((r) => [r.id, r]));

/** Reference lists, whole and including inactive rows so old movements still resolve their names. */
/** `value` once it has stopped changing for `ms` (serial and customer searches). */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useRefs(enabled = true) {
  const all = { includeInactive: true };
  const materials = useWarehouseQuery<Material[]>("/materials", all, enabled);
  const locations = useWarehouseQuery<StockLocation[]>("/stock-locations", all, enabled);
  const units = useWarehouseQuery<Unit[]>("/units", all, enabled);
  const categories = useWarehouseQuery<Category[]>("/categories", all, enabled);
  return useMemo(
    () => ({
      materials: byId(materials.data),
      locations: byId(locations.data),
      units: byId(units.data),
      categories: byId(categories.data),
      materialList: materials.data ?? [],
      locationList: locations.data ?? [],
      unitList: units.data ?? [],
      categoryList: categories.data ?? [],
      isPending: materials.isPending || locations.isPending || units.isPending || categories.isPending,
      // A failed list leaves its pickers empty and its names unresolved: callers show RefsError.
      error: materials.error ?? locations.error ?? units.error ?? categories.error,
      refetch: () => {
        for (const refetch of [materials.refetch, locations.refetch, units.refetch, categories.refetch]) void refetch();
      },
    }),
    [
      materials.data, locations.data, units.data, categories.data,
      materials.isPending, locations.isPending, units.isPending, categories.isPending,
      materials.error, locations.error, units.error, categories.error,
      materials.refetch, locations.refetch, units.refetch, categories.refetch,
    ],
  );
}

/** The bad numbers of a rejected transfer (409 `{ message, invalid }`); empty for any other error. */
export function rejections(error: unknown): TransferRejection[] {
  if (!(error instanceof ApiError) || typeof error.body !== "object" || error.body === null) return [];
  const invalid = (error.body as { invalid?: unknown }).invalid;
  return Array.isArray(invalid) ? (invalid as TransferRejection[]) : [];
}

/** The lines that stopped a delivery reversal (409 `{ message, blocking }`); empty for any other error. */
export function blockers(error: unknown): DeliveryReversalBlock[] {
  if (!(error instanceof ApiError) || typeof error.body !== "object" || error.body === null) return [];
  const blocking = (error.body as { blocking?: unknown }).blocking;
  return Array.isArray(blocking) ? (blocking as DeliveryReversalBlock[]) : [];
}

/** The next UUID in sort order, so `GET /serials?after=<next>&limit=1` returns this serial first (the list pages newest-first by `id < after`). */
function nextUuid(id: string): string | undefined {
  const h = (BigInt(`0x${id.replaceAll("-", "")}`) + BigInt(1)).toString(16).padStart(32, "0");
  if (h.length > 32) return undefined;
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One serial by id. The API has no `GET /serials/:id` yet, so ask for the single newest serial below the next id.
 * Tenant scope and soft deletes are the list's own: another tenant's or a deleted serial comes back as `null`.
 * shortcut: replace with a by-id endpoint (and a movements filter by serial) when the API grows them.
 */
export function useSerial(rawId: string) {
  const id = rawId.toLowerCase(); // ids are stored lower case; an upper-case address still resolves
  const valid = UUID.test(id);
  const q = useWarehouseQuery<Serial[]>("/serials", { after: valid ? nextUuid(id) : undefined, limit: 1 }, valid);
  return { ...q, serial: q.data?.[0]?.id === id ? q.data[0] : q.data ? null : undefined, invalid: !valid };
}
