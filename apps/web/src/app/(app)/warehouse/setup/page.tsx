"use client";

import { LOCATION_TYPES, LOCATION_TYPE_LABEL, MATERIAL_KINDS, MATERIAL_KIND_LABEL } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadError, RefsError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import { useRefs, useWarehouseQuery } from "@/lib/warehouse";

const PAGE = 25;
// Lists the pickers read (useRefs) and the stock table, refreshed along with the list that changed.
const REF_PATHS = ["/units", "/categories", "/stock-locations", "/materials", "/stock/summary", "/dashboards/warehouse"];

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
      { head: "Code", cell: (r) => <span className="font-medium">{text(r, "code")}</span> },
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
  const tabs = [
    ["materials", "Materials"],
    ["units", "Units"],
    ["categories", "Categories"],
    ["locations", "Locations"],
    ...(can(me, "TECHNICIAN_PORTAL", "R") ? [["tools", "Tools"]] : []),
  ];
  return (
    <div>
      <PageHeader title="Setup" description="Materials, units, categories, locations and tools. Deactivated rows leave the pickers but old records keep their names." />
      <Tabs defaultValue="materials">
        {/* Phones: the tab strip scrolls sideways inside its own region instead of widening the page (UX-04). */}
        <div className="overflow-x-auto p-0.5 [scrollbar-width:none]">
          <TabsList>
            {tabs.map(([k, label]) => (
              <TabsTrigger key={k} value={k}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map(([k]) => (
          <TabsContent key={k} value={k}>
            <SetupList spec={SPECS[k]} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function SetupList({ spec }: { spec: Spec }) {
  const me = useMe();
  const refs = useRefs();
  const [inactive, setInactive] = useState(false);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const list = useWarehouseQuery<Row[]>(spec.path, { includeInactive: inactive || undefined });
  const rows = list.data ?? [];
  const pages = Math.ceil(rows.length / PAGE);
  const p = Math.min(page, Math.max(pages - 1, 0)); // the list can shrink under the page (filter, deactivation)
  const shown = rows.slice(p * PAGE, (p + 1) * PAGE);
  const canC = can(me, "WAREHOUSE", "C");
  const canU = can(me, "WAREHOUSE", "U");
  const cols = spec.columns.length + 2;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm" htmlFor="show-inactive-warehouse-setup">
          <Checkbox
            id="show-inactive-warehouse-setup"
            checked={inactive}
            onCheckedChange={(checked) => {
              setInactive(checked === true);
              setPage(0);
            }}
          />
          Show inactive
        </label>
        {canC && (
          <Button onClick={() => setEditing("new")}>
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
              <TableHeader>
                <TableRow>
                  {spec.columns.map((c, i) => (
                    <TableHead key={c.head} className={i === 0 ? "pl-4" : ""}>
                      {c.head}
                    </TableHead>
                  ))}
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-4 text-right">{canU && <span className="sr-only">Edit</span>}</TableHead>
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
                  <TableRow key={r.id}>
                    {spec.columns.map((c, i) => (
                      <TableCell key={c.head} className={i === 0 ? "pl-4" : ""}>
                        {c.cell(r, refs)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <StatusBadge tone={r.isActive ? "success" : "neutral"}>{r.isActive ? "Active" : "Inactive"}</StatusBadge>
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      {canU && (
                        <Button variant="ghost" size="sm" onClick={() => setEditing(r)} aria-label={`Edit ${text(r, spec.fields[0].key)}`}>
                          <Pencil />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {list.data && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                      {inactive ? `No ${spec.noun}s yet.` : `No active ${spec.noun}s.`}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
          {rows.length > PAGE && (
            <div className="flex items-center justify-between gap-3 pt-4 text-sm text-muted-foreground">
              <span>
                Page {p + 1} of {pages}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={p === 0} onClick={() => setPage(p - 1)}>
                  <ChevronLeft /> Previous
                </Button>
                <Button variant="outline" size="sm" disabled={p + 1 >= pages} onClick={() => setPage(p + 1)}>
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-md">{editing && <SetupForm spec={spec} row={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}</DialogContent>
      </Dialog>
    </>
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

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{row ? `Edit ${spec.noun}` : `New ${spec.noun}`}</DialogTitle>
      </DialogHeader>
      {refsFailed && <RefsError refs={refs} focusAfter={() => document.getElementById(`setup-${spec.fields[0].key}`)} />}
      {spec.fields.map((f) => {
        const id = `setup-${f.key}`;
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
            <NativeSelect id={id} value={values[f.key]} onChange={set(f.key)} disabled={!!row && f.fixed} className="w-full!">
              <NativeSelectOption value="">{f.optional ? "None" : "Select"}</NativeSelectOption>
              {options.map(([v, l]) => (
                <NativeSelectOption key={v} value={v}>
                  {l}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          );
        }
        return (
          <Field key={f.key} label={f.label} htmlFor={id}>
            {input}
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
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid || save.isPending}>
          {row ? "Save changes" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  );
}
