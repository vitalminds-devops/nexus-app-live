"use client";

import { KYC_KIND_LABEL, KYC_KINDS, LOG_OPTION_KIND_LABEL, ROLE_LABEL, ROLES, SALES_STEP_LABEL, SALES_STEPS, UNRESTRICTABLE_ROLES, type LogOptionKind, type Module } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Field } from "@/components/customer-form";
import { StatusBadge } from "@/components/status-badge";
import { NativeSelect, NativeSelectOption, NativeSelectOptGroup } from "@/components/ui/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadError } from "@/components/warehouse/list-parts";
import { api, ApiError } from "@/lib/api";
import { qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";

const PAGE = 25;

type Row = { id: string; isActive: boolean } & Record<string, unknown>;
type Options = [string, string][];

/** Where a picker's choices come from: another reference list, optionally one log-option kind or top-level rows only. */
interface Source {
  path: string;
  kind?: LogOptionKind;
  topLevel?: boolean;
  label: (r: Row) => string;
}

interface FieldSpec {
  key: string;
  label: string;
  type: "text" | "number" | "bool" | "multi" | "select";
  max?: number;
  optional?: boolean;
  /** Number fields: the smallest whole number accepted (default 0). */
  min?: number;
  /** Number fields: left empty on edit, the value is cleared (sent as null) instead of kept. */
  clearable?: boolean;
  /** Chosen when creating, shown but not changeable on edit. */
  fixed?: boolean;
  hint?: string;
  options?: Options;
  source?: Source;
}

interface Spec {
  key: string;
  label: string;
  group: string;
  path: string;
  /** The module the list's GET is guarded by (reference-data.controller.ts); maintenance is SETTINGS. */
  read: Module;
  noun: string;
  description: string;
  /** Log options: one list per kind, all served by /log-options. */
  kind?: LogOptionKind;
  fields: FieldSpec[];
  columns: {
    head: string;
    cell: (r: Row, lookup: (s: Source, id: string) => string) => ReactNode;
  }[];
}

const text = (r: Row, k: string) => String(r[k] ?? "");
const list = (r: Row, k: string) => (Array.isArray(r[k]) ? (r[k] as string[]) : []);
const name: FieldSpec = { key: "name", label: "Name", type: "text", max: 100 };
const nameCol = {
  head: "Name",
  cell: (r: Row) => <span className="font-medium">{text(r, "name")}</span>,
};
const byName = (r: Row) => text(r, "name");
const ACTIONS: Source = { path: "/log-options", kind: "ACTION", label: byName };
const TEAMS: Source = { path: "/sales-teams", label: byName };
const PARENTS: Source = {
  path: "/remark-classifications",
  topLevel: true,
  label: byName,
};

/** Roles a sales source can be limited to: administrators may always use every source. */
const SOURCE_ROLES: Options = ROLES.filter((r) => !UNRESTRICTABLE_ROLES.includes(r)).map((r) => [r, ROLE_LABEL[r]]);

const OPTION_NOUN: Record<LogOptionKind, string> = {
  CHANNEL: "channel",
  CONCERN: "concern",
  ACTION: "action",
  CX_CATEGORY: "CX category",
  PAYMENT_TYPE: "payment type",
  BANK: "bank",
  IBAS_CODE: "IBAS code",
};

const logOption = (kind: LogOptionKind, group: string, description: string, extra: FieldSpec[] = [], columns: Spec["columns"] = []): Spec => ({
  key: kind,
  label: LOG_OPTION_KIND_LABEL[kind],
  group,
  path: "/log-options",
  read: "BUSINESS_CENTER",
  noun: OPTION_NOUN[kind],
  description,
  kind,
  fields: [name, ...extra],
  columns: [nameCol, ...columns],
});

const SPECS: Spec[] = [
  {
    key: "plans",
    label: "Plans",
    group: "Sales",
    path: "/plans",
    read: "SALES",
    noun: "plan",
    description: "Plans sold on close deals and instant installs, and the KYC documents each one needs before the job order is created.",
    fields: [
      { key: "family", label: "Family", type: "text", max: 100 },
      name,
      {
        key: "points",
        label: "Points",
        type: "number",
        optional: true,
        hint: "Sales points for targets; empty for none.",
      },
      {
        key: "downloadMbps",
        label: "Download speed (Mbps)",
        type: "number",
        optional: true,
        min: 1,
        clearable: true,
        hint: "VeriFi checks speed tests against it; empty if not recorded.",
      },
      {
        key: "requiredKycKinds",
        label: "Required KYC documents",
        type: "multi",
        options: KYC_KINDS.map((k) => [k, KYC_KIND_LABEL[k]]),
        hint: "None ticked: no KYC needed.",
      },
    ],
    columns: [
      { head: "Family", cell: (r) => text(r, "family") },
      nameCol,
      { head: "Points", cell: (r) => text(r, "points") || "—" },
      { head: "Download (Mbps)", cell: (r) => text(r, "downloadMbps") || "—" },
      {
        head: "KYC",
        cell: (r) =>
          list(r, "requiredKycKinds")
            .map((k) => KYC_KIND_LABEL[k as keyof typeof KYC_KIND_LABEL])
            .join(", ") || "None",
      },
    ],
  },
  {
    key: "sales-sources",
    label: "Sales sources",
    group: "Sales",
    path: "/sales-sources",
    read: "SALES",
    noun: "sales source",
    description: "Where a deal came from. A source limited to some roles is only offered to them (administrators can use every source).",
    fields: [
      name,
      {
        key: "roles",
        label: "Only for these roles",
        type: "multi",
        options: SOURCE_ROLES,
        hint: "None ticked: every role that opens deals.",
      },
    ],
    columns: [
      nameCol,
      {
        head: "Roles",
        cell: (r) =>
          list(r, "roles")
            .map((x) => ROLE_LABEL[x as keyof typeof ROLE_LABEL])
            .join(", ") || "Every role",
      },
    ],
  },
  {
    key: "isp-providers",
    label: "ISP providers",
    group: "Sales",
    path: "/isp-providers",
    read: "SALES",
    noun: "ISP provider",
    description: "The prospect's current internet provider, picked on leads.",
    fields: [name],
    columns: [nameCol],
  },
  {
    key: "sales-teams",
    label: "Sales teams",
    group: "Sales",
    path: "/sales-teams",
    read: "SALES",
    noun: "sales team",
    description: "Teams that agents and external agents belong to.",
    fields: [name],
    columns: [nameCol],
  },
  {
    key: "external-agents",
    label: "External agents",
    group: "Sales",
    path: "/external-agents",
    read: "SALES",
    noun: "external agent",
    description: "Freelance agents credited on deals. They don't sign in to Nexus (0011).",
    fields: [
      { key: "firstName", label: "First name", type: "text", max: 100 },
      { key: "lastName", label: "Last name", type: "text", max: 100 },
      {
        key: "salesStep",
        label: "Sales step",
        type: "select",
        optional: true,
        options: SALES_STEPS.map((s) => [s, SALES_STEP_LABEL[s]]),
      },
      {
        key: "salesTeamId",
        label: "Sales team",
        type: "select",
        optional: true,
        source: TEAMS,
      },
    ],
    columns: [
      {
        head: "Name",
        cell: (r) => <span className="font-medium">{`${text(r, "firstName")} ${text(r, "lastName")}`}</span>,
      },
      {
        head: "Step",
        cell: (r) => (r.salesStep ? SALES_STEP_LABEL[r.salesStep as keyof typeof SALES_STEP_LABEL] : "—"),
      },
      {
        head: "Team",
        cell: (r, lookup) => (r.salesTeamId ? lookup(TEAMS, text(r, "salesTeamId")) : "—"),
      },
    ],
  },
  {
    key: "remark-classifications",
    label: "Remark classifications",
    group: "Dispatch",
    path: "/remark-classifications",
    read: "DISPATCH",
    noun: "classification",
    description: "How dispatch classifies a visit's outcome. A classification can have sub-classifications, two levels deep.",
    fields: [
      name,
      {
        key: "parentId",
        label: "Under",
        type: "select",
        optional: true,
        fixed: true,
        source: PARENTS,
        hint: "Empty: a top-level classification. Can't be changed later.",
      },
    ],
    columns: [
      nameCol,
      {
        head: "Under",
        cell: (r, lookup) => (r.parentId ? lookup(PARENTS, text(r, "parentId")) : "—"),
      },
    ],
  },
  logOption("CHANNEL", "Business center", "How a customer reached the business center (call, walk-in, chat…)."),
  logOption("CX_CATEGORY", "Business center", "Categories for CX logs."),
  logOption(
    "ACTION",
    "Business center",
    "What the business center did about a concern. An action that opens a job order forces the log's status to For JO.",
    [
      {
        key: "forcesJobOrder",
        label: "Opens a job order (status For JO)",
        type: "bool",
      },
    ],
    [{ head: "Opens a JO", cell: (r) => (r.forcesJobOrder ? "Yes" : "—") }],
  ),
  logOption(
    "CONCERN",
    "Business center",
    "What the customer called about, and the actions allowed for it per service type. No action ticked: any action.",
    [
      {
        key: "technicalActionIds",
        label: "Actions allowed, technical",
        type: "multi",
        source: ACTIONS,
      },
      {
        key: "nonTechnicalActionIds",
        label: "Actions allowed, non-technical",
        type: "multi",
        source: ACTIONS,
      },
    ],
    [
      {
        head: "Technical",
        cell: (r) => list(r, "technicalActionIds").length || "Any",
      },
      {
        head: "Non-technical",
        cell: (r) => list(r, "nonTechnicalActionIds").length || "Any",
      },
    ],
  ),
  logOption(
    "PAYMENT_TYPE",
    "Collections",
    "How a payment was made. Some types need the bank recorded.",
    [{ key: "requiresBank", label: "Needs a bank", type: "bool" }],
    [{ head: "Needs a bank", cell: (r) => (r.requiresBank ? "Yes" : "—") }],
  ),
  logOption("BANK", "Collections", "Banks picked on payments that need one."),
  logOption("IBAS_CODE", "Collections", "IBAS codes and what they mean, for the IBAS imports."),
];

/** One reference list, whole, for the tenant the screen acts on. The key starts like the pickers' so saves refresh them too. */
function useList(path: string, enabled = true) {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: [path.slice(1), "settings", tenantId],
    queryFn: () => api<Row[]>("GET", `${path}${qs({ includeInactive: true, tenantId })}`),
    enabled: enabled && !!tenantId,
  });
}

function sourceOptions(rows: Row[] | undefined, s: Source, keep: string[]): Options {
  return (rows ?? []).filter((r) => (!s.kind || r.kind === s.kind) && (!s.topLevel || !r.parentId) && (r.isActive || keep.includes(r.id))).map((r) => [r.id, s.label(r)]);
}

/**
 * Settings → Reference data (UI-7): the tenant's lists behind the pickers, one section each. Rows are deactivated,
 * never deleted, so old records keep their names. Sections show for roles that can read the list; adding needs
 * SETTINGS create and editing SETTINGS update (Sales Support adds, administrators also edit).
 */
export function ReferenceDataPanel() {
  const me = useMe();
  const { tenantId } = useSession();
  const specs = SPECS.filter((s) => can(me, s.read, "R"));
  const [key, setKey] = useState(specs[0]?.key);
  const spec = specs.find((s) => s.key === key) ?? specs[0];

  if (!tenantId) return <Card className="py-16 text-center text-muted-foreground">Pick a tenant in the sidebar to edit its reference data.</Card>;
  if (!spec) return <Card className="py-16 text-center text-muted-foreground">Your role can&apos;t read any reference list.</Card>;
  const groups = [...new Set(specs.map((s) => s.group))];

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <nav aria-label="Reference lists" className="lg:w-60 lg:shrink-0">
        {/* Phones and tablets: one picker; desktop: the lists grouped by where they're used. */}
        <NativeSelect aria-label="Reference list" value={spec.key} onChange={(e) => setKey(e.target.value)} className="w-full! lg:hidden">
          {groups.map((g) => (
            <NativeSelectOptGroup key={g} label={g}>
              {specs
                .filter((s) => s.group === g)
                .map((s) => (
                  <NativeSelectOption key={s.key} value={s.key}>
                    {s.label}
                  </NativeSelectOption>
                ))}
            </NativeSelectOptGroup>
          ))}
        </NativeSelect>
        <div className="hidden space-y-4 lg:block">
          {groups.map((g) => (
            <div key={g}>
              <h2 className="mb-1 px-3 text-[13px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">{g}</h2>
              <ul className="space-y-1">
                {specs
                  .filter((s) => s.group === g)
                  .map((s) => (
                    <li key={s.key}>
                      <button
                        type="button"
                        aria-current={s.key === spec.key ? "true" : undefined}
                        onClick={() => setKey(s.key)}
                        className="flex h-9 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-current:bg-muted aria-current:text-foreground"
                      >
                        {s.label}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      <div className="min-w-0 flex-1">
        <ReferenceList key={spec.key} spec={spec} />
      </div>
    </div>
  );
}

function ReferenceList({ spec }: { spec: Spec }) {
  const me = useMe();
  const [inactive, setInactive] = useState(false);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  // The dialog opens without a Trigger: focus goes back to the button that opened it, or Show inactive when its row left the list.
  const opener = useRef<string | null>(null);
  const open = (row: Row | "new") => {
    opener.current = row === "new" ? "ref-new" : `ref-edit-${row.id}`;
    setEditing(row);
  };
  const all = useList(spec.path);
  // Columns that name another row: a parent is in this list, a team in /sales-teams (same cache as the form's picker).
  const teams = useList(
    TEAMS.path,
    spec.fields.some((f) => f.source === TEAMS),
  );
  const lookup = (s: Source, id: string) => {
    const rows = s.path === spec.path ? all.data : s.path === TEAMS.path ? teams.data : undefined;
    const r = rows?.find((x) => x.id === id);
    return r ? s.label(r) : "—";
  };
  const rows = (all.data ?? []).filter((r) => (!spec.kind || r.kind === spec.kind) && (inactive || r.isActive));
  const pages = Math.ceil(rows.length / PAGE);
  const p = Math.min(page, Math.max(pages - 1, 0)); // the list can shrink under the page (filter, deactivation)
  const shown = rows.slice(p * PAGE, (p + 1) * PAGE);
  const canC = can(me, "SETTINGS", "C");
  const canU = can(me, "SETTINGS", "U");
  const cols = spec.columns.length + 2;
  const first = (r: Row) => text(r, spec.fields[0].key);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 className="font-semibold">{spec.label}</h2>
          <p className="text-sm text-muted-foreground">{spec.description}</p>
        </div>
        {canC && (
          <Button id="ref-new" onClick={() => open("new")}>
            <Plus /> New {spec.noun}
          </Button>
        )}
      </div>
      <label className="mb-3 flex items-center gap-2 text-sm">
        <Checkbox
          id="ref-show-inactive"
          checked={inactive}
          onCheckedChange={(v) => {
            setInactive(v === true);
            setPage(0);
          }}
        />
        Show inactive
      </label>
      {all.isError ? (
        <LoadError error={all.error} onRetry={() => void all.refetch()} focusAfter={() => document.getElementById("ref-show-inactive")} />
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
                {all.isPending &&
                  Array.from({ length: 4 }, (_, i) => (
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
                        {c.cell(r, lookup)}
                      </TableCell>
                    ))}
                    <TableCell>
                      <StatusBadge tone={r.isActive ? "success" : "neutral"}>{r.isActive ? "Active" : "Inactive"}</StatusBadge>
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      {canU && (
                        <Button id={`ref-edit-${r.id}`} variant="ghost" size="sm" onClick={() => open(r)} aria-label={`Edit ${first(r)}`}>
                          <Pencil />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {all.data && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={cols} className="py-12 text-center text-muted-foreground">
                      {inactive ? `Nothing in ${spec.label} yet.` : `No active rows in ${spec.label}.`}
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
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (document.getElementById(opener.current ?? "") ?? document.getElementById("ref-show-inactive"))?.focus();
          }}
        >
          {editing && <ReferenceForm spec={spec} row={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

type Value = string | boolean | string[];

const initial = (f: FieldSpec, row: Row | null): Value => {
  const v = row?.[f.key];
  if (f.type === "bool") return v === true;
  if (f.type === "multi") return Array.isArray(v) ? (v as string[]) : [];
  return v == null ? "" : String(v);
};

function ReferenceForm({ spec, row, onDone }: { spec: Spec; row: Row | null; onDone: () => void }) {
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(spec.fields.map((f) => [f.key, initial(f, row)])));
  const [active, setActive] = useState(row?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  // One request per submit (DESIGN-SYSTEM § 6 Form submit).
  const saving = useRef(false);
  const needs = (path: string) => spec.fields.some((f) => f.source?.path === path);
  const sourceLists: Record<string, ReturnType<typeof useList>> = {
    "/log-options": useList("/log-options", needs("/log-options")),
    "/sales-teams": useList("/sales-teams", needs("/sales-teams")),
    "/remark-classifications": useList("/remark-classifications", needs("/remark-classifications")),
  };

  const str = (k: string) => (typeof values[k] === "string" ? (values[k] as string).trim() : "");
  const bad = (f: FieldSpec) => {
    if (f.type === "number") return str(f.key) !== "" && (!/^\d{1,9}$/.test(str(f.key)) || Number(str(f.key)) < (f.min ?? 0));
    if (f.type === "text" || f.type === "select") return !f.optional && str(f.key) === "";
    return false;
  };
  // A picker whose list hasn't loaded would show "None" for a stored choice: hold it and saving until the list is there.
  const unready = (f: FieldSpec) => {
    const list = f.source && sourceLists[f.source.path];
    return !!list && (list.isLoading || (list.isError && !list.data));
  };
  const valid = !spec.fields.some(bad) && !spec.fields.some(unready);
  const sourceError = (f: FieldSpec) => {
    const list = f.source && sourceLists[f.source.path];
    if (!list || !list.isError || list.data) return null;
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load the options for {f.label}</AlertTitle>
        <AlertDescription>
          <p>{list.error.message}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1"
            disabled={list.isFetching}
            onClick={() => {
              // Retry leaves with the alert: keep focus in the form.
              document.getElementById(`ref-${spec.fields[0].key}`)?.focus();
              void list.refetch();
            }}
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  };

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {};
      for (const f of spec.fields) {
        if (row && f.fixed) continue;
        const v = values[f.key];
        if (f.type === "bool" || f.type === "multi") body[f.key] = v;
        else if (f.type === "number") {
          if (str(f.key) !== "") body[f.key] = Number(str(f.key));
          else if (row && f.clearable) body[f.key] = null;
        } else if (str(f.key) !== "") body[f.key] = str(f.key);
        else if (row && f.optional) body[f.key] = null; // clears the step or team
      }
      if (row)
        return api("PATCH", `${spec.path}/${row.id}`, {
          ...body,
          isActive: active,
        });
      return api("POST", spec.path, {
        ...body,
        ...(spec.kind && { kind: spec.kind }),
        tenantId: tenantId ?? undefined,
      });
    },
    onSuccess: () => {
      toast.success(row ? "Changes saved" : `New ${spec.noun} added`);
      void qc.invalidateQueries({ queryKey: [spec.path.slice(1)] });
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
  const set = (k: string, v: Value) => setValues((old) => ({ ...old, [k]: v }));

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{row ? `Edit ${spec.noun}` : `New ${spec.noun}`}</DialogTitle>
        <DialogDescription>{spec.label}</DialogDescription>
      </DialogHeader>
      {spec.fields.map((f) => {
        const id = `ref-${f.key}`;
        const v = values[f.key];
        // Inactive rows stay pickable while chosen, so editing doesn't silently drop them.
        const options = f.source ? sourceOptions(sourceLists[f.source.path]?.data, f.source, Array.isArray(v) ? v : [String(v)]) : (f.options ?? []);
        if (f.type === "bool") {
          return (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <Checkbox checked={values[f.key] === true} onCheckedChange={(v) => set(f.key, v === true)} /> {f.label}
            </label>
          );
        }
        if (f.type === "multi") {
          const picked = values[f.key] as string[];
          return (
            <fieldset key={f.key} className="space-y-2">
              <legend className="text-sm font-medium">{f.label}</legend>
              {unready(f) ? null : options.length === 0 ? (
                <p className="text-sm text-muted-foreground">{f.source ? "Nothing to pick yet." : ""}</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {options.map(([v, l]) => (
                    <label key={v} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={picked.includes(v)} onCheckedChange={(c) => set(f.key, c === true ? [...picked, v] : picked.filter((x) => x !== v))} /> {l}
                    </label>
                  ))}
                </div>
              )}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
              {sourceError(f)}
            </fieldset>
          );
        }
        return (
          <Field key={f.key} label={f.optional && f.type !== "number" ? `${f.label} (optional)` : f.label} htmlFor={id}>
            {f.type === "select" ? (
              <NativeSelect id={id} value={String(values[f.key])} onChange={(e) => set(f.key, e.target.value)} disabled={(!!row && f.fixed) || unready(f)} className="w-full!">
                <NativeSelectOption value="">{f.optional ? "None" : "Select"}</NativeSelectOption>
                {options.map(([v, l]) => (
                  <NativeSelectOption key={v} value={v}>
                    {l}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : (
              <Input id={id} inputMode={f.type === "number" ? "numeric" : undefined} maxLength={f.max} value={String(values[f.key])} onChange={(e) => set(f.key, e.target.value)} />
            )}
            {f.type === "number" && bad(f) && <p className="text-xs text-destructive">Enter a whole number, {f.min ?? 0} or more.</p>}
            {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            {sourceError(f)}
          </Field>
        );
      })}
      {row && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} /> Active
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
