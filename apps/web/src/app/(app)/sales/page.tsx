"use client";

import { JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, LEAD_STATUS_LABEL, LEAD_STATUSES, type DuplicateMatch, type LeadStatus } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, FileText, Handshake, MoreHorizontal, Pencil, Plus, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AddressFields, type AddressErrors } from "@/components/address-fields";
import { DatePicker, DateTimePicker } from "@/components/date-picker";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { Field } from "@/components/customer-form";
import { CustomerPicker } from "@/components/customer-picker";
import { DuplicateCustomerDialog } from "@/components/duplicate-customer-dialog";
import { JobOrderQueue, useJobOrderCounts } from "@/components/job-order-queue";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { KycFiles, useKycFiles } from "@/components/kyc-files";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { LoadError } from "@/components/warehouse/list-parts";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { checkDuplicates } from "@/lib/duplicate-check";
import { useAfterMenuCloses, useReturnFocus } from "@/lib/focus";
import { date, fromLocalInput, fullName, nowLocalInput, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe, useSession } from "@/lib/session";
import type { Customer, Lead, Named, Person, Plan } from "@/lib/types";

const QUEUES = [
  { status: "FOR_VERIFICATION", empty: "Nothing to verify.", hint: "Sales support checks the close deal and its KYC, then sends it to validation." },
  {
    status: "FOR_VALIDATION",
    empty: "Nothing to validate.",
    hint: "The account is validated before confirmation. A deal can go back to verification or be blacklisted.",
  },
  { status: "FOR_CONFIRMATION", empty: "Nothing to confirm.", hint: "The installation schedule is confirmed with the customer, then the job order goes to dispatch." },
] as const;

const TABS = ["leads", ...QUEUES.map((q) => q.status)] as const;
type Tab = (typeof TABS)[number];

const tabClass =
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:border-transparent data-active:text-foreground group-data-horizontal/tabs:after:bottom-[-1px]";

/** Sales pipeline (CRM F1–F4): leads, close deal, and the verification → validation → confirmation queues (0002). */
export default function PipelinePage() {
  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <Pipeline />
    </Suspense>
  );
}

function Pipeline() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const [newLead, setNewLead] = useState(false);
  const counts = useJobOrderCounts();
  // The open tab lives in the URL so it survives a refresh and can be linked to.
  const param = params.get("tab");
  const tab: Tab = TABS.includes(param as Tab) ? (param as Tab) : "leads";
  const select = (value: string) => router.replace(`?tab=${value}`, { scroll: false });

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Leads and close deals, then verification, validation and confirmation before dispatch."
        actions={
          can(me, "SALES", "C") && (
            <Button
              onClick={() => {
                select("leads"); // where the new lead will appear
                setNewLead(true);
              }}
            >
              <Plus /> New lead
            </Button>
          )
        }
      />
      <Tabs value={tab} onValueChange={select} className="gap-6">
        {/* Scrolls inside itself on phones; the page never scrolls sideways (DESIGN-SYSTEM § 5.1). */}
        <div className="overflow-x-auto overflow-y-hidden border-b">
          <TabsList variant="line" aria-label="Pipeline views" className="group-data-horizontal/tabs:h-11 gap-0 p-0">
            <TabsTrigger value="leads" className={tabClass}>
              <Users aria-hidden /> Leads
            </TabsTrigger>
            {QUEUES.map((q) => (
              <Fragment key={q.status}>
                {/* The stages in order: a deal moves left to right. */}
                <ChevronRight aria-hidden className="size-4 flex-none text-muted-foreground" />
                <TabsTrigger value={q.status} className={tabClass}>
                  {JOB_ORDER_STATUS_LABEL[q.status].replace("For ", "")}
                  <TabCount value={counts.data ? (counts.data[q.status] ?? 0) : undefined} />
                </TabsTrigger>
              </Fragment>
            ))}
          </TabsList>
        </div>
        <TabsContent value="leads">
          <LeadsTab />
        </TabsContent>
        {QUEUES.map((q) => (
          <TabsContent key={q.status} value={q.status}>
            <p className="mb-4 text-sm text-muted-foreground">{q.hint}</p>
            <JobOrderQueue status={q.status} empty={q.empty} />
          </TabsContent>
        ))}
      </Tabs>
      {newLead && <LeadDialog onClose={() => setNewLead(false)} />}
    </>
  );
}

function TabCount({ value }: { value: number | undefined }) {
  if (value === undefined) return null;
  return (
    <Badge variant={value ? "default" : "secondary"} className="tabular-nums">
      {value}
      <span className="sr-only"> job orders</span>
    </Badge>
  );
}

const LEAD_TONE = (s: LeadStatus) => (s === "OPPORTUNITY" ? "info" : s === "LEAD" ? "neutral" : "warning");

function LeadsTab() {
  const me = useMe();
  const cursor = useCursor();
  const [status, setStatus] = useState("");
  const [closed, setClosed] = useState("false");
  const [dialog, setDialog] = useState<{ kind: "edit" | "close"; lead: Lead } | null>(null);
  const [openJo, setOpenJo] = useState<string | null>(null);
  const menu = useAfterMenuCloses();
  const statusFilter = useRef<HTMLSelectElement>(null);
  const list = useQuery({
    queryKey: ["leads", status, closed, cursor.after],
    queryFn: () => api<Lead[]>("GET", `/leads${qs({ status, closed, after: cursor.after, limit: PAGE_SIZE })}`),
  });
  const canCreate = can(me, "SALES", "C");
  const canEdit = can(me, "SALES", "U");
  const tz = me.tenant?.timezone;
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    cursor.reset();
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <NativeSelect ref={statusFilter} aria-label="Lead status" value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
          <NativeSelectOption value="">All statuses</NativeSelectOption>
          {LEAD_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {LEAD_STATUS_LABEL[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {/* Open leads are the work list; closed deals are followed through their job order. */}
        {/* Toggle buttons from the official Button; toggle-group (DESIGN-SYSTEM § 6) is not installed (UI/UX 04B report). */}
        <div role="group" aria-label="Show" className="inline-flex gap-1 rounded-full border bg-background p-1">
          {[
            ["false", "Open leads"],
            ["true", "Closed deals"],
            ["", "All"],
          ].map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={closed === value ? "default" : "ghost"}
              aria-pressed={closed === value}
              onClick={() => reset(setClosed)(value)}
              className="rounded-full"
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {list.isPending && <p role="status" className="sr-only">Loading leads</p>}
      {list.isError ? (
        <LoadError error={list.error} onRetry={() => {
          // Retry disappears with the error; keep focus on the filters, as Customers does.
          statusFilter.current?.focus();
          void list.refetch();
        }} />
      ) : (
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Customer</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Job order</TableHead>
              <TableHead className="hidden md:table-cell">JO status</TableHead>
              <TableHead className="hidden lg:table-cell">Plan</TableHead>
              <TableHead className="hidden lg:table-cell">Remarks</TableHead>
              <TableHead className="hidden sm:table-cell">Created</TableHead>
              <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isPending && (
              <TableRow>
                <TableCell colSpan={8} className="pl-4">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            )}
            {list.data?.map((lead) => {
              const jo = lead.jobOrder;
              return (
                // A closed deal opens its job order: that is where the deal moves on (0002).
                <TableRow
                  key={lead.id}
                  className={jo ? "cursor-pointer" : undefined}
                  onClick={jo ? (event) => {
                    // Focus the row menu first so that closing the sheet returns focus to this row.
                    event.currentTarget.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus();
                    setOpenJo(jo.id);
                  } : undefined}
                >
                  <TableCell className="pl-4">
                    <div className="font-medium">{fullName(lead.customer)}</div>
                    <div className="text-xs text-muted-foreground">{lead.customer.mobileNumber ?? "—"}</div>
                  </TableCell>
                  <TableCell>
                    {jo ? (
                      <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                        <CheckCircle2 className="size-4" aria-hidden /> Closed deal
                      </span>
                    ) : (
                      <StatusBadge tone={LEAD_TONE(lead.status)}>{LEAD_STATUS_LABEL[lead.status]}</StatusBadge>
                    )}
                  </TableCell>
                  <TableCell className="hidden font-medium whitespace-nowrap md:table-cell">{jo ? jo.joNumber : <span className="font-normal text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {jo ? <StatusBadge tone={JOB_ORDER_STATUS_TONE[jo.status]}>{JOB_ORDER_STATUS_LABEL[jo.status]}</StatusBadge> : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  {/* The plan is chosen at close deal, so open leads have none (DATA-MAPPING § job orders). */}
                  <TableCell className="hidden whitespace-nowrap lg:table-cell">{jo?.plan ? `${jo.plan.family} · ${jo.plan.name}` : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="hidden max-w-64 truncate lg:table-cell">{lead.remarks ?? "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell">{date(lead.createdAt, tz)}</TableCell>
                  {/* Same row menu as the job order queues. */}
                  <TableCell className="pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {(jo || canCreate || canEdit) && (
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${fullName(lead.customer)}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48" onCloseAutoFocus={menu.onCloseAutoFocus}>
                          {jo ? (
                            <DropdownMenuItem onSelect={menu.select(() => setOpenJo(jo.id))}>
                              <FileText /> View job order
                            </DropdownMenuItem>
                          ) : (
                            <>
                              {canCreate && (
                                <DropdownMenuItem onSelect={menu.select(() => setDialog({ kind: "close", lead }))}>
                                  <Handshake /> Close deal
                                </DropdownMenuItem>
                              )}
                              {canEdit && (
                                <DropdownMenuItem onSelect={menu.select(() => setDialog({ kind: "edit", lead }))}>
                                  <Pencil /> Edit lead
                                </DropdownMenuItem>
                              )}
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {list.isSuccess && list.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="whitespace-normal">
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No leads here.</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      )}
      <CursorPager cursor={cursor} rows={list.data} />
      {dialog?.kind === "edit" && <LeadDialog lead={dialog.lead} onClose={() => setDialog(null)} />}
      {dialog?.kind === "close" && <CloseDealDialog lead={dialog.lead} onClose={() => setDialog(null)} onClosed={setOpenJo} />}
      {/* After close deal the lead leaves the open list, so its menu is gone: fall back to the filter. */}
      <JobOrderSheet id={openJo} onClose={() => setOpenJo(null)} fallbackFocus={() => statusFilter.current} />
    </>
  );
}

function ErrorAlert({ error, id }: { error: string | null; id?: string }) {
  return error ? (
    <Alert variant="destructive">
      <AlertDescription id={id}>{error}</AlertDescription>
    </Alert>
  ) : null;
}

/** New lead (pick a customer or add a prospect) or edit an open lead. Agents always own their leads (server rule). */
function LeadDialog({ lead, onClose }: { lead?: Lead; onClose: () => void }) {
  const me = useMe();
  const { tenantId } = useSession();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [newProspect, setNewProspect] = useState(false);
  const submission = useRef<{ id: string; tenantId: string | null }>(null);
  const [submissionConflict, setSubmissionConflict] = useState(false);
  const [submissionUncertain, setSubmissionUncertain] = useState(false);
  const [recovered, setRecovered] = useState<Lead | null>(null);
  const [checking, setChecking] = useState(false);
  const [duplicates, setDuplicates] = useState<{ form: FormData; matches: DuplicateMatch[] } | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const returnFocus = useReturnFocus();
  const [existingIspId, setExistingIspId] = useState(lead?.existingIspId ?? "");
  const [externalAgentId, setExternalAgentId] = useState(lead?.externalAgentId ?? "");
  const referenceTenantId = lead?.tenantId ?? customer?.tenantId ?? tenantId;
  const referenceQuery = qs({ tenantId: referenceTenantId });
  const pickAgent = me.role !== "SALES_AGENT";
  const agents = useQuery({
    queryKey: ["people", referenceTenantId, "SALES_AGENT"],
    queryFn: () => api<Person[]>("GET", `/users/lookup${qs({ role: "SALES_AGENT", tenantId: referenceTenantId })}`),
    enabled: pickAgent && referenceTenantId !== null,
  });
  const isps = useQuery({
    queryKey: ["isp-providers", referenceTenantId],
    queryFn: () => api<Named[]>("GET", `/isp-providers${referenceQuery}`),
    enabled: referenceTenantId !== null,
  });
  const externalAgents = useQuery({
    queryKey: ["external-agents", referenceTenantId],
    queryFn: () => api<Person[]>("GET", `/external-agents${referenceQuery}`),
    enabled: referenceTenantId !== null,
  });

  function selectCustomer(next: typeof customer) {
    if ((next?.tenantId ?? tenantId) !== referenceTenantId) {
      setExistingIspId("");
      setExternalAgentId("");
    }
    setCustomer(next);
  }

  function refreshSavedRecords() {
    void qc.invalidateQueries({ queryKey: ["leads"] });
    void qc.invalidateQueries({ queryKey: ["customers"] });
  }

  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const opt = (k: string) => String(form.get(k) ?? "").trim() || (lead ? null : undefined);
      const fields = {
        status: String(form.get("status")),
        remarks: opt("remarks"),
        existingIspId: existingIspId === (lead?.existingIspId ?? "") ? undefined : existingIspId || null,
        externalAgentId: externalAgentId === (lead?.externalAgentId ?? "") ? undefined : externalAgentId || null,
        agentId: pickAgent ? String(form.get("agentId") ?? "") || undefined : undefined,
      };
      if (lead) return api<Lead>("PATCH", `/leads/${lead.id}`, fields);
      if (customer) return api<Lead>("POST", "/leads", { ...fields, customerId: customer.id });
      submission.current ??= { id: crypto.randomUUID(), tenantId };
      return api<Lead>("POST", "/leads/prospect", {
        submissionId: submission.current.id,
        lead: fields,
        customer: {
          firstName: String(form.get("firstName")).trim(),
          lastName: String(form.get("lastName")).trim(),
          ...Object.fromEntries(
            ["mobileNumber", "birthday", "provinceCode", "cityCode", "barangayCode", "street"].map((k) => [k, String(form.get(k) ?? "").trim() || undefined]),
          ),
          tenantId: submission.current.tenantId ?? undefined,
        },
      });
    },
    onSuccess: () => {
      toast.success(lead ? "Lead updated" : "Lead created");
      refreshSavedRecords();
      onClose();
    },
    onError: (e) => {
      if (newProspect && e instanceof ApiError && e.code === "PROSPECT_SUBMISSION_COMMITTED") {
        refreshSavedRecords();
        setSubmissionConflict(true);
        setError(e.message);
        return;
      }
      if (newProspect && (!(e instanceof ApiError) || e.status >= 500)) {
        refreshSavedRecords();
        setSubmissionUncertain(true);
        setError("Could not save the lead. Retry to recover an earlier save.");
        return;
      }
      setError(e instanceof ApiError ? e.message : "Could not save the lead");
    },
    onSettled: () => { saving.current = false; },
  });

  const recover = useMutation({
    mutationFn: ({ id, tenantId }: NonNullable<typeof submission.current>) =>
      api<Lead>("GET", `/leads/prospect/${id}${qs({ tenantId })}`),
    onSuccess: (original) => {
      refreshSavedRecords();
      setRecovered(original);
      setSubmissionConflict(true);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError && e.status === 404
      ? "The original submission could not be found yet. Retry the save to check again."
      : "Could not recover the original submission. Try again."),
    onSettled: () => { saving.current = false; },
  });

  function recoverOriginal() {
    if (saving.current || !submission.current) return;
    saving.current = true;
    recover.mutate(submission.current);
  }

  function startDistinctSubmission() {
    if (saving.current) return;
    submission.current = { id: crypto.randomUUID(), tenantId };
    setSubmissionConflict(false);
    setSubmissionUncertain(false);
    setRecovered(null);
    setError(null);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current || submissionConflict) return;
    setError(null);
    if (!lead && !customer && !newProspect) return setError("Pick a customer or add a new prospect.");
    saving.current = true;
    const form = new FormData(e.currentTarget);
    // Once a prospect was sent, a retry could match the customer its own lost save created.
    if (!lead && !customer && !submission.current) {
      const field = (k: string) => String(form.get(k) ?? "").trim() || undefined;
      setChecking(true);
      const matches = await checkDuplicates({
        firstName: field("firstName"),
        lastName: field("lastName"),
        birthday: field("birthday"),
        mobileNumber: field("mobileNumber"),
        tenantId,
      });
      setChecking(false);
      if (matches.length) {
        saving.current = false;
        setDuplicates({ form, matches });
        return;
      }
    }
    save.mutate(form);
  }

  function saveAnyway(form: FormData) {
    if (saving.current) return;
    saving.current = true;
    save.mutate(form);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !saving.current && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" {...returnFocus}>
        <DialogHeader>
          <DialogTitle>{lead ? "Edit lead" : "New lead"}</DialogTitle>
          <DialogDescription>{lead ? fullName(lead.customer) : "A call card that is not a close deal yet."}</DialogDescription>
        </DialogHeader>
        <form id="lead-form" onSubmit={submit} className="space-y-4">
          <ErrorAlert error={error} />
          {(submissionUncertain || submissionConflict) && (
            <div className="space-y-2">
              {recovered && <p role="status">Original saved prospect: {fullName(recovered.customer)}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={save.isPending || recover.isPending} onClick={recoverOriginal}>
                  Recover original submission
                </Button>
                {submissionConflict && (
                  <Button type="button" variant="outline" disabled={recover.isPending} onClick={startDistinctSubmission}>
                    Start distinct submission
                  </Button>
                )}
              </div>
            </div>
          )}
          {!lead && !newProspect && (
            <div className="space-y-2">
              {!customer && <Label htmlFor="customer-search">Customer</Label>}
              <CustomerPicker
                id="customer-search"
                value={customer}
                onChange={selectCustomer}
                placeholder="Search by name, mobile or account no."
                resultDetail={(candidate) => candidate.mobileNumber ?? candidate.accountNumber}
              />
              {!customer && (
                <Button type="button" variant="outline" size="sm" onClick={() => setNewProspect(true)}>
                  Add a new prospect
                </Button>
              )}
            </div>
          )}
          {newProspect && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First name" htmlFor="firstName">
                <Input id="firstName" name="firstName" required />
              </Field>
              <Field label="Last name" htmlFor="lastName">
                <Input id="lastName" name="lastName" required />
              </Field>
              <Field label="Mobile number" htmlFor="mobileNumber">
                <Input id="mobileNumber" name="mobileNumber" inputMode="tel" />
              </Field>
              <Field label="Birthday" htmlFor="birthday">
                <DatePicker id="birthday" name="birthday" clearable years={[1900, new Date().getFullYear()]} className="w-full" />
              </Field>
              <AddressFields />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status" htmlFor="status">
              <NativeSelect id="status" name="status" defaultValue={lead?.status ?? "LEAD"} className="w-full!">
                {LEAD_STATUSES.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {LEAD_STATUS_LABEL[s]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Current ISP" htmlFor="existingIspId">
              <NativeSelect id="existingIspId" value={existingIspId} onChange={(e) => setExistingIspId(e.target.value)} className="w-full!">
                <NativeSelectOption value="">None / unknown</NativeSelectOption>
                {lead?.existingIspId && !isps.data?.some((i) => i.id === lead.existingIspId) && (
                  <NativeSelectOption value={lead.existingIspId}>Previously selected ISP</NativeSelectOption>
                )}
                {isps.data?.map((i) => (
                  <NativeSelectOption key={i.id} value={i.id}>
                    {i.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field label="External agent" htmlFor="externalAgentId">
              <NativeSelect id="externalAgentId" value={externalAgentId} onChange={(e) => setExternalAgentId(e.target.value)} className="w-full!">
                <NativeSelectOption value="">None</NativeSelectOption>
                {lead?.externalAgentId && !externalAgents.data?.some((a) => a.id === lead.externalAgentId) && (
                  <NativeSelectOption value={lead.externalAgentId}>Previously selected external agent</NativeSelectOption>
                )}
                {externalAgents.data?.map((agent) => (
                  <NativeSelectOption key={agent.id} value={agent.id}>{fullName(agent)}</NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            {pickAgent && (
              <Field label="Agent" htmlFor="agentId" className="sm:col-span-2">
                <NativeSelect id="agentId" name="agentId" defaultValue={lead?.agentId ?? ""} className="w-full!">
                  <NativeSelectOption value="">No agent</NativeSelectOption>
                  {agents.data?.map((a) => (
                    <NativeSelectOption key={a.id} value={a.id}>
                      {a.firstName} {a.lastName}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </div>
          <Field label="Remarks" htmlFor="remarks">
            <Textarea id="remarks" name="remarks" rows={3} maxLength={2000} defaultValue={lead?.remarks ?? ""} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={checking || save.isPending || recover.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button ref={saveButton} type="submit" form="lead-form" disabled={checking || save.isPending || recover.isPending || submissionConflict}>
            {checking ? "Checking…" : save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
      {duplicates && (
        <DuplicateCustomerDialog
          matches={duplicates.matches}
          onUse={(existing) => {
            setDuplicates(null);
            selectCustomer(existing);
            setNewProspect(false);
          }}
          onSaveAnyway={() => saveAnyway(duplicates.form)}
          onBack={() => setDuplicates(null)}
          // The prospect fields are gone after "Use this customer".
          returnFocus={() => document.getElementById("firstName") ?? saveButton.current}
        />
      )}
    </Dialog>
  );
}

/** Close deal: opens the ACTIVATION job order in For verification. KYC the plan needs is checked here and on the server (0002). */
function CloseDealDialog({ lead, onClose, onClosed }: { lead: Lead; onClose: () => void; onClosed: (jobOrderId: string) => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [planId, setPlanId] = useState("");
  const [complementary, setComplementary] = useState(false);
  const [alternateAddress, setAlternateAddress] = useState(false);
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const saving = useRef(false);
  const returnFocus = useReturnFocus();
  const planField = useRef<HTMLSelectElement>(null);
  const referenceQuery = qs({ tenantId: lead.tenantId });
  const plans = useQuery({ queryKey: ["plans", lead.tenantId], queryFn: () => api<Plan[]>("GET", `/plans${referenceQuery}`) });
  const sources = useQuery({ queryKey: ["sales-sources", lead.tenantId], queryFn: () => api<Named[]>("GET", `/sales-sources${referenceQuery}`) });
  const files = useKycFiles(lead.customerId);
  const plan = plans.data?.find((p) => p.id === planId);
  // Only a successful read can say a file is missing; a failed read shows its own error and Retry (KycFiles).
  const kycKnown = !plan?.requiredKycKinds.length || files.isSuccess;
  const missing = (files.isSuccess && plan?.requiredKycKinds.filter((k) => !files.data.some((f) => f.kind === k))) || [];

  const save = useMutation({
    mutationFn: (body: object) => api<Lead>("POST", `/leads/${lead.id}/close-deal`, body),
    onSuccess: (closed) => {
      toast.success(`Deal closed: ${closed.jobOrder?.joNumber ?? "job order"} is waiting for verification`);
      // Show the new job order right away; the lead itself leaves the open list.
      if (closed.jobOrder) onClosed(closed.jobOrder.id);
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      onClose();
    },
    onError: (e) => {
      // A lost response may hide a committed close (a retry then gets 409), so refresh what the lists show.
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      setError(e instanceof ApiError ? e.message : "Could not close the deal");
    },
    onSettled: () => {
      saving.current = false;
      // The submit button was disabled while saving; return focus to the form (DESIGN-SYSTEM § 11).
      requestAnimationFrame(() => planField.current?.focus());
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    setError(null);
    const form = new FormData(e.currentTarget);
    const serviceProvinceCode = String(form.get("provinceCode") ?? "");
    const serviceCityCode = String(form.get("cityCode") ?? "");
    const serviceBarangayCode = String(form.get("barangayCode") ?? "");
    const serviceStreet = String(form.get("street") ?? "").trim();
    const errors: AddressErrors = alternateAddress
      ? {
          // Only the first empty level: the ones below it stay disabled until it is picked.
          ...(!serviceProvinceCode
            ? { provinceCode: "Pick a province." }
            : !serviceCityCode
              ? { cityCode: "Pick a city or municipality." }
              : !serviceBarangayCode && { barangayCode: "Pick a barangay." }),
          ...((!serviceStreet || serviceStreet.length > 300) && { street: "Enter a street address of up to 300 characters." }),
        }
      : {};
    setAddressErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      // Focus the first field to fix; a parent level left empty keeps its children disabled.
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return;
    }
    saving.current = true;
    save.mutate({
      planId,
      salesSourceId: String(form.get("salesSourceId")),
      installationType: String(form.get("installationType")).trim(),
      closedDealAt: fromLocalInput(String(form.get("closedDealAt"))),
      installationSchedule: fromLocalInput(String(form.get("installationSchedule") ?? "")),
      isComplementary: complementary,
      ...(alternateAddress && { serviceProvinceCode, serviceCityCode, serviceBarangayCode, serviceStreet }),
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !saving.current && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" {...returnFocus}>
        <DialogHeader>
          <DialogTitle>Close deal</DialogTitle>
          <DialogDescription>{fullName(lead.customer)} · creates an activation job order for verification.</DialogDescription>
        </DialogHeader>
        <form
          id="close-form"
          onSubmit={submit}
          // A corrected address field drops its own error; the rest wait for the next submit.
          onChange={(e) => {
            const id = (e.target as HTMLElement).id as keyof AddressErrors;
            if (addressErrors[id]) setAddressErrors((current) => { const next = { ...current }; delete next[id]; return next; });
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <ErrorAlert error={error} id="close-form-error" />
          </div>
          <Field label="Plan" htmlFor="planId">
            <NativeSelect
              ref={planField}
              id="planId"
              required
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              aria-describedby={error ? "close-form-error" : undefined}
              className="w-full!"
            >
              <NativeSelectOption value="">Choose a plan</NativeSelectOption>
              {plans.data?.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.family} · {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Sales source" htmlFor="salesSourceId">
            <NativeSelect id="salesSourceId" name="salesSourceId" required defaultValue="" className="w-full!">
              <NativeSelectOption value="" disabled>
                Choose a source
              </NativeSelectOption>
              {sources.data?.map((s) => (
                <NativeSelectOption key={s.id} value={s.id}>
                  {s.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Installation type" htmlFor="installationType">
            <Input id="installationType" name="installationType" required maxLength={100} placeholder="e.g. New installation" />
          </Field>
          <Field label="Closed at" htmlFor="closedDealAt">
            <DateTimePicker id="closedDealAt" name="closedDealAt" defaultValue={nowLocalInput()} />
          </Field>
          <Field label="Installation schedule (optional)" htmlFor="installationSchedule">
            <DateTimePicker id="installationSchedule" name="installationSchedule" clearable />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox checked={complementary} onCheckedChange={(v) => setComplementary(v === true)} /> Complementary
          </label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend id="close-service-address" className="mb-1.5 text-sm font-medium">Service address</legend>
            <RadioGroup
              aria-labelledby="close-service-address"
              name="serviceAddress"
              value={alternateAddress ? "alternate" : "customer"}
              onValueChange={(value) => setAlternateAddress(value === "alternate")}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem id="deal-address-customer" value="customer" />
                <Label htmlFor="deal-address-customer">The customer&apos;s address</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem id="deal-address-alternate" value="alternate" />
                <Label htmlFor="deal-address-alternate">Another address</Label>
              </div>
            </RadioGroup>
            {alternateAddress && (
              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <AddressFields errors={addressErrors} />
              </div>
            )}
          </fieldset>
          {plan && (
            <div className="space-y-2 sm:col-span-2">
              <div className="text-sm font-medium">
                KYC documents for {plan.name}
                {plan.requiredKycKinds.length === 0 && <span className="font-normal text-muted-foreground"> · none required</span>}
              </div>
              {plan.requiredKycKinds.length > 0 && <KycFiles customerId={lead.customerId} required={plan.requiredKycKinds} />}
            </div>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="close-form" disabled={save.isPending || !plan || !kycKnown || missing.length > 0}>
            {missing.length ? `${missing.length} KYC file${missing.length > 1 ? "s" : ""} missing` : save.isPending ? "Saving…" : "Close deal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
