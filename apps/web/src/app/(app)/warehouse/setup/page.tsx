"use client";

import { LOCATION_TYPES, LOCATION_TYPE_LABEL, MATERIAL_KINDS, MATERIAL_KIND_LABEL } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, CircleOff, Layers, Package, Plus, Warehouse } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { CursorPager, PAGE_SIZE } from "@/components/cursor-pager";
import { Field } from "@/components/customer-form";
import { FacetFilter } from "@/components/facet-filter";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { PageHeader } from "@/components/page-header";
import { RowActions } from "@/components/row-actions";
import { StatusGlyph } from "@/components/status-glyph";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadError, RefsError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import { useRefs, useWarehouseQuery, type SummaryRow } from "@/lib/warehouse";

// Lists the pickers read (useRefs) and the stock table, refreshed along with the list that changed.
const REF_PATHS = ["/units", "/categories", "/stock-locations", "/materials", "/stock/summary", "/dashboards/warehouse"];
const TAB = "flex-none gap-2 px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";
/** Radix Select cannot hold "", so an optional field's "None" item uses this value. */
const NONE = "__none";

type Row = { id: string; isActive: boolean } & Record<string, unknown>;
type Refs = ReturnType<typeof useRefs>;
type Kind = "text" | "unit" | "category" | "type" | "kind" | "number";
interface FieldSpec {
  key: string;
  label: string;
  kind: Kind;
  max?: number;
  /** Chosen when creating, shown but not changeable on edit. */
  fixed?: boolean;
  optional?: boolean;
  /** A cleared number is sent as `null` on edit (it clears the value) instead of being left out. */
  nullable?: boolean;
  hint?: string;
}
interface Spec {
  path: string;
  noun: string;
  fields: FieldSpec[];
  columns: { head: string; cell: (r: Row, refs: Refs) => ReactNode }[];
}

const text = (r: Row, k: string) => String(r[k] ?? "");
const name: FieldSpec = { key: "name", label: "Name", kind: "text", max: 100 };
const nameCol = { head: "Name", cell: (r: Row) => <span className="font-medium">{text(r, "name")}</span> };

const SPECS: Record<string, Spec> = {
  materials: {
    path: "/materials",
    noun: "material",
    fields: [
      { key: "code", label: "Code", kind: "text", max: 50 },
      { key: "description", label: "Description", kind: "text", max: 300 },
      { key: "kind", label: "Kind", kind: "kind", fixed: true },
      { key: "unitId", label: "Unit", kind: "unit" },
      { key: "categoryId", label: "Category", kind: "category", optional: true },
      { key: "reorderLevel", label: "Reorder level", kind: "number", optional: true, nullable: true, hint: "In the material's own unit (meters for reels). Warehouses only." },
    ],
    columns: [
      { head: "Code", cell: (r) => <span className="font-mono text-[13px] font-medium">{text(r, "code")}</span> },
      { head: "Description", cell: (r) => text(r, "description") },
      { head: "Kind", cell: (r) => MATERIAL_KIND_LABEL[r.kind as keyof typeof MATERIAL_KIND_LABEL] },
      { head: "Unit", cell: (r, refs) => refs.units.get(text(r, "unitId"))?.name ?? "—" },
      { head: "Category", cell: (r, refs) => (r.categoryId ? (refs.categories.get(text(r, "categoryId"))?.name ?? "—") : "—") },
      { head: "Reorder level", cell: (r) => (r.reorderLevel == null ? "—" : String(r.reorderLevel)) },
    ],
  },
  units: { path: "/units", noun: "unit", fields: [name], columns: [nameCol] },
  categories: { path: "/categories", noun: "category", fields: [name], columns: [nameCol] },
  locations: {
    path: "/stock-locations",
    noun: "location",
    fields: [name, { key: "type", label: "Type", kind: "type", fixed: true }],
    columns: [nameCol, { head: "Type", cell: (r) => LOCATION_TYPE_LABEL[r.type as keyof typeof LOCATION_TYPE_LABEL] }],
  },
  tools: {
    path: "/tools",
    noun: "tool",
    fields: [
      name,
      { key: "totalQty", label: "Total", kind: "number", optional: true },
      { key: "availableQty", label: "Available", kind: "number", optional: true },
      { key: "defectiveQty", label: "Defective", kind: "number", optional: true },
    ],
    columns: [nameCol, { head: "Total", cell: (r) => text(r, "totalQty") }, { head: "Available", cell: (r) => text(r, "availableQty") }, { head: "Defective", cell: (r) => text(r, "defectiveQty") }],
  },
};

export default function SetupPage() {
  const me = useMe();
  const canTools = can(me, "TECHNICIAN_PORTAL", "R");
  const [tab, setTab] = useState("materials");
  // Every list is read whole, inactive included: the tabs show counts and the Status facet filters here.
  const all = { includeInactive: true };
  const lists = {
    materials: useWarehouseQuery<Row[]>(SPECS.materials.path, all),
    units: useWarehouseQuery<Row[]>(SPECS.units.path, all),
    categories: useWarehouseQuery<Row[]>(SPECS.categories.path, all),
    locations: useWarehouseQuery<Row[]>(SPECS.locations.path, all),
    tools: useWarehouseQuery<Row[]>(SPECS.tools.path, all, canTools),
  };
  const tabs = [
    ["materials", "Materials"],
    ["units", "Units"],
    ["categories", "Categories"],
    ["locations", "Locations"],
    ...(canTools ? [["tools", "Tools"]] : []),
  ] as const;
  const key = tab as keyof typeof lists;
  const spec = SPECS[tab];
  const count = lists[key].data?.length;

  return (
    <>
      <PageHeader
        title="Setup"
        count={count === undefined ? undefined : `${count} ${spec.noun}${count === 1 ? "" : "s"}`}
        description="Materials, units, categories, locations and tools. Deactivated rows leave the pickers but old records keep their names."
      />
      <Tabs value={tab} onValueChange={setTab} className="gap-0">
        {/* Phones: the tab strip scrolls sideways inside its own region instead of widening the page (UX-04). */}
        <TabsList variant="line" aria-label="Setup lists" className="group-data-horizontal/tabs:h-11 mb-4 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-0 py-0 [scrollbar-width:none]">
          {tabs.map(([k, label]) => (
            <TabsTrigger key={k} value={k} className={TAB}>
              {label}
              {lists[k as keyof typeof lists].data && <span className="rounded-full bg-muted px-2 py-px text-xs font-medium tabular-nums">{lists[k as keyof typeof lists].data?.length}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* Keyed by tab: each list starts on page 1 with no filter. */}
        <TabsContent value={tab}>
          <SetupList key={tab} tab={tab} spec={spec} list={lists[key]} materials={lists.materials.data} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function SetupList({ tab, spec, list, materials }: { tab: string; spec: Spec; list: ReturnType<typeof useWarehouseQuery<Row[]>>; materials: Row[] | undefined }) {
  const me = useMe();
  const refs = useRefs();
  const qc = useQueryClient();
  const summary = useWarehouseQuery<SummaryRow[]>("/stock/summary", undefined, tab === "materials");
  const [status, setStatus] = useState<"active" | "inactive">();
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const all = useMemo(() => list.data ?? [], [list.data]);
  const rows = all.filter((r) => !status || r.isActive === (status === "active"));
  const pages = Math.ceil(rows.length / PAGE_SIZE);
  const p = Math.min(page, Math.max(pages - 1, 0)); // the list can shrink under the page (filter, deactivation)
  const shown = rows.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
  const canC = can(me, "WAREHOUSE", "C");
  const canU = can(me, "WAREHOUSE", "U");
  const cols = spec.columns.length + 1 + (canU ? 1 : 0);

  const toggle = useMutation({
    mutationFn: (r: Row) => api("PATCH", `${spec.path}/${r.id}`, { isActive: !r.isActive }),
    onSuccess: (_, r) => {
      toast.success(r.isActive ? "Deactivated. It leaves the pickers; old records keep its name." : "Reactivated.");
      for (const path of [spec.path, ...REF_PATHS]) void qc.invalidateQueries({ queryKey: [path] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : `Could not change the ${spec.noun}`),
  });

  const kpis = useMemo<KpiItem[]>(() => {
    const active = all.filter((r) => r.isActive).length;
    const used = (key: string) => new Set((materials ?? []).map((m) => m[key])).size;
    const fourth: KpiItem =
      tab === "materials"
        ? {
            icon: CircleAlert,
            label: "Below reorder",
            value: all.filter((m) => m.isActive && m.reorderLevel != null && (summary.data?.find((s) => s.materialId === m.id)?.usable.warehouse ?? 0) < Number(m.reorderLevel)).length,
            note: "Needs restocking",
          }
        : tab === "locations"
          ? { icon: Warehouse, label: "Warehouses", value: all.filter((r) => r.type === "WAREHOUSE").length, note: "Stock-keeping sites" }
          : tab === "tools"
            ? { icon: CircleAlert, label: "Defective", value: all.reduce((t, r) => t + Number(r.defectiveQty ?? 0), 0), note: "Tools out of use" }
            : { icon: Package, label: "Used by materials", value: used(tab === "units" ? "unitId" : "categoryId"), note: `${tab === "units" ? "Units" : "Categories"} in use` };
    return [
      { icon: Layers, label: "Total", value: all.length, note: `${spec.noun}s on record` },
      { icon: Check, label: "Active", value: active, note: "Offered in pickers" },
      { icon: CircleOff, label: "Inactive", value: all.length - active, note: "Hidden from pickers" },
      fourth,
    ];
  }, [all, materials, summary.data, spec.noun, tab]);

  return (
    <>
      <KpiStrip items={kpis} loading={list.isPending} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ListToolbar
          facets={
            <FacetFilter
              label="Status"
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(0);
              }}
              options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
            />
          }
        />
        {canC && (
          <Button className="mb-3 rounded-full" onClick={() => setEditing("new")}>
            <Plus /> New {spec.noun}
          </Button>
        )}
      </div>
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <Table className="min-w-[560px]">
              <TableHeader className="bg-muted/40">
                <TableRow>
                  {spec.columns.map((c, i) => (
                    <TableHead key={c.head} className={i === 0 ? "h-10 pl-4" : ""}>
                      {c.head}
                    </TableHead>
                  ))}
                  <TableHead>Status</TableHead>
                  {canU && (
                    <TableHead className="w-12 pr-4">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isPending &&
                  Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={cols} className="pl-4">
                        <Skeleton className="h-8 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {shown.map((r) => (
                  <TableRow key={r.id} className={canU ? "cursor-pointer" : undefined} onClick={canU ? () => setEditing(r) : undefined}>
                    {spec.columns.map((c, i) => (
                      <TableCell key={c.head} className={i === 0 ? "pl-4" : ""}>
                        {c.cell(r, refs)}
                      </TableCell>
                    ))}
                    <TableCell>{r.isActive ? <StatusGlyph shape="check" tone="success">Active</StatusGlyph> : <StatusGlyph shape="dash" tone="neutral">Inactive</StatusGlyph>}</TableCell>
                    {canU && (
                      <TableCell className="pr-3 text-right">
                        <RowActions
                          name={text(r, spec.fields[0].key)}
                          primary={{ label: "Edit", onSelect: () => setEditing(r) }}
                          menu={[{ label: r.isActive ? "Deactivate" : "Reactivate", destructive: r.isActive, onSelect: () => toggle.mutate(r) }]}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {list.data && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                      {status ? `No ${status} ${spec.noun}s.` : `No ${spec.noun}s yet.`}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          {/* The same pager as the cursor lists: it shows Next only when a full page has more behind it, so a last full page is trimmed by one. */}
          <CursorPager
            cursor={{ stack: [], after: undefined, page: p + 1, next: () => setPage(p + 1), previous: () => setPage(p - 1), reset: () => setPage(0) }}
            rows={p + 1 < pages ? shown : shown.slice(0, PAGE_SIZE - 1)}
          />
        </>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <SetupDialog>{editing && <SetupForm spec={spec} row={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}</SetupDialog>
      </Dialog>
    </>
  );
}

/** Opened from a row pill or the page button, which has no Trigger: closing returns focus to where it was. */
function SetupDialog({ children }: { children: ReactNode }) {
  const returnFocus = useReturnFocus();
  return (
    <DialogContent {...returnFocus} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
      {children}
    </DialogContent>
  );
}

function SetupForm({ spec, row, onDone }: { spec: Spec; row: Row | null; onDone: () => void }) {
  const refs = useRefs();
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(spec.fields.map((f) => [f.key, row?.[f.key] == null ? "" : String(row[f.key])])));
  const [active, setActive] = useState(row?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  const bad = (f: FieldSpec) => {
    const v = values[f.key].trim();
    if (f.kind === "number") return v !== "" && !/^\d{1,9}$/.test(v);
    return !f.optional && v === "";
  };
  // Unit and category choices come from the reference lists.
  const refsFailed = !!refs.error && spec.fields.some((f) => f.kind === "unit" || f.kind === "category");
  const valid = !spec.fields.some(bad) && !refsFailed;

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {};
      for (const f of spec.fields) {
        if (row && f.fixed) continue;
        const v = values[f.key].trim();
        if (f.kind === "number") {
          if (v !== "") body[f.key] = Number(v);
          else if (row && f.nullable) body[f.key] = null;
        } else if (v !== "") body[f.key] = v;
        else if (row && f.optional) body[f.key] = null; // clears the category
      }
      if (row) return api("PATCH", `${spec.path}/${row.id}`, { ...body, isActive: active });
      return api("POST", spec.path, { ...body, tenantId: tenantId ?? undefined });
    },
    onSuccess: () => {
      toast.success(row ? "Changes saved" : `New ${spec.noun} added`);
      for (const path of [spec.path, ...REF_PATHS]) void qc.invalidateQueries({ queryKey: [path] });
      onDone();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : `Could not save the ${spec.noun}`),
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
  const set = (k: string) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const disabled = !valid || save.isPending;

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{row ? `Edit ${spec.noun}` : `New ${spec.noun}`}</DialogTitle>
        <DialogDescription>{row ? `Changes apply everywhere this ${spec.noun} is picked.` : "Required fields are marked. Save stays grey until they are filled."}</DialogDescription>
      </DialogHeader>
      {refsFailed && <RefsError refs={refs} focusAfter={() => document.getElementById(`setup-${spec.fields[0].key}`)} />}
      {spec.fields.map((f) => {
        const id = `setup-${f.key}`;
        const locked = !!row && !!f.fixed;
        let input: ReactNode;
        if (f.kind === "text" || f.kind === "number") {
          input = <Input id={id} aria-describedby={f.hint ? `${id}-hint` : undefined} inputMode={f.kind === "number" ? "numeric" : undefined} maxLength={f.max} value={values[f.key]} onChange={set(f.key)} />;
        } else {
          const options: [string, string][] =
            f.kind === "unit"
              ? refs.unitList.filter((u) => u.isActive || u.id === values[f.key]).map((u) => [u.id, u.name])
              : f.kind === "category"
                ? refs.categoryList.filter((c) => c.isActive || c.id === values[f.key]).map((c) => [c.id, c.name])
                : f.kind === "type"
                  ? LOCATION_TYPES.map((t) => [t, LOCATION_TYPE_LABEL[t]])
                  : MATERIAL_KINDS.map((k) => [k, MATERIAL_KIND_LABEL[k]]);
          input = (
            <Select value={values[f.key] || (f.optional ? NONE : "")} onValueChange={(v) => set(f.key)({ target: { value: v === NONE ? "" : v } })} disabled={locked}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="Select" />
              </SelectTrigger>
              <SelectContent>
                {f.optional && <SelectItem value={NONE}>None</SelectItem>}
                {options.map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        }
        return (
          <Field key={f.key} label={`${f.label} ${f.optional ? "(optional)" : "(required)"}`} htmlFor={id}>
            {input}
            {locked && <p className="text-xs text-muted-foreground">Locked after creation.</p>}
            {f.hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{f.hint}</p>}
            {f.kind === "number" && bad(f) && <p className="text-xs text-destructive">Enter a whole number, 0 or more.</p>}
          </Field>
        );
      })}
      {row && (
        <label className="flex items-center gap-2 text-sm" htmlFor="warehouse-setup-record-active">
          <Checkbox id="warehouse-setup-record-active" checked={active} onCheckedChange={(checked) => setActive(checked === true)} />
          Active
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" className="rounded-full" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" className="rounded-full aria-disabled:cursor-not-allowed aria-disabled:bg-muted aria-disabled:text-muted-foreground" aria-disabled={disabled || undefined} onClick={(e) => disabled && e.preventDefault()}>
          {row ? "Save changes" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  );
}
