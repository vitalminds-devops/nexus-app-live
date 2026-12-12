"use client";

import { JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, LEAD_STATUS_LABEL, LEAD_STATUSES, type LeadStatus } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, FileText, Handshake, MoreHorizontal, Pencil, Plus, Search, Users } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useDeferredValue, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AddressFields } from "@/components/address-fields";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { Field, pillSelectClass, selectClass } from "@/components/customer-form";
import { JobOrderQueue, useJobOrderCounts } from "@/components/job-order-queue";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { KycFiles, useKycFiles } from "@/components/kyc-files";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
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
  "h-11 flex-none gap-2 rounded-none px-3 text-muted-foreground data-active:text-foreground group-data-horizontal/tabs:after:bottom-[-1px]";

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
        <div className="overflow-x-auto border-b">
          <TabsList variant="line" aria-label="Pipeline views" className="h-11 gap-0 p-0">
            <TabsTrigger value="leads" className={tabClass}>
              <Users aria-hidden /> Leads
            </TabsTrigger>
            {QUEUES.map((q) => (
              <Fragment key={q.status}>
                {/* The stages in order: a deal moves left to right. */}
                <ChevronRight aria-hidden className="size-4 flex-none text-gray-300" />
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
    <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
      {value}
      <span className="sr-only"> job orders</span>
    </span>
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
        <select aria-label="Lead status" value={status} onChange={(e) => reset(setStatus)(e.target.value)} className={pillSelectClass}>
          <option value="">All statuses</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {LEAD_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {/* Open leads are the work list; closed deals are followed through their job order. */}
        <div role="group" aria-label="Show" className="inline-flex rounded-full border bg-background p-1">
          {[
            ["false", "Open leads"],
            ["true", "Closed deals"],
            ["", "All"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={closed === value}
              onClick={() => reset(setClosed)(value)}
              className={`rounded-full px-3 py-1 text-sm ${closed === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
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
              <TableHead className="w-12" />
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
                <TableRow key={lead.id} className={jo ? "cursor-pointer" : undefined} onClick={jo ? () => setOpenJo(jo.id) : undefined}>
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
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${fullName(lead.customer)}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {jo ? (
                            <DropdownMenuItem onSelect={() => setOpenJo(jo.id)}>
                              <FileText /> View job order
                            </DropdownMenuItem>
                          ) : (
                            <>
                              {canCreate && (
                                <DropdownMenuItem onSelect={() => setDialog({ kind: "close", lead })}>
                                  <Handshake /> Close deal
                                </DropdownMenuItem>
                              )}
                              {canEdit && (
                                <DropdownMenuItem onSelect={() => setDialog({ kind: "edit", lead })}>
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
            {list.data?.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                  No leads here.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <CursorPager cursor={cursor} rows={list.data} />
      {dialog?.kind === "edit" && <LeadDialog lead={dialog.lead} onClose={() => setDialog(null)} />}
      {dialog?.kind === "close" && <CloseDealDialog lead={dialog.lead} onClose={() => setDialog(null)} onClosed={setOpenJo} />}
      <JobOrderSheet id={openJo} onClose={() => setOpenJo(null)} />
    </>
  );
}

function ErrorAlert({ error }: { error: string | null }) {
  return error ? (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  ) : null;
}

/** New lead (pick a customer or add a prospect) or edit an open lead. Agents always own their leads (server rule). */
function LeadDialog({ lead, onClose }: { lead?: Lead; onClose: () => void }) {
  const me = useMe();
  const { tenantId } = useSession();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Pick<Customer, "id" | "tenantId" | "firstName" | "lastName"> | null>(null);
  const [newProspect, setNewProspect] = useState(false);
  const submission = useRef<{ id: string; tenantId: string | null }>(null);
  const [submissionConflict, setSubmissionConflict] = useState(false);
  const [submissionUncertain, setSubmissionUncertain] = useState(false);
  const [recovered, setRecovered] = useState<Lead | null>(null);
  const saving = useRef(false);
  const [search, setSearch] = useState("");
  const [existingIspId, setExistingIspId] = useState(lead?.existingIspId ?? "");
  const [externalAgentId, setExternalAgentId] = useState(lead?.externalAgentId ?? "");
  const referenceTenantId = lead?.tenantId ?? customer?.tenantId ?? tenantId;
  const referenceQuery = qs({ tenantId: referenceTenantId });
  const q = useDeferredValue(search.trim());
  const matches = useQuery({
    queryKey: ["customers", q, "", "pick"],
    queryFn: () => api<Customer[]>("GET", `/customers${qs({ q, limit: 6 })}`),
    enabled: !lead && !customer && !newProspect && q.length >= 2,
  });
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

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current || submissionConflict) return;
    setError(null);
    if (!lead && !customer && !newProspect) return setError("Pick a customer or add a new prospect.");
    saving.current = true;
    save.mutate(new FormData(e.currentTarget));
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !saving.current && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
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
          {!lead && !customer && !newProspect && (
            <div className="space-y-2">
              <Label htmlFor="customer-search">Customer</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="customer-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, mobile or account no." className="pl-9" />
              </div>
              <div className="rounded-lg border">
                {matches.data?.map((c) => (
                  <button type="button" key={c.id} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => selectCustomer(c)}>
                    <span className="font-medium">{fullName(c)}</span>
                    <span className="text-muted-foreground">{c.mobileNumber ?? c.accountNumber ?? ""}</span>
                  </button>
                ))}
                <button type="button" className="w-full px-3 py-2 text-left text-sm font-medium text-primary hover:bg-muted" onClick={() => setNewProspect(true)}>
                  + Add a new prospect
                </button>
              </div>
            </div>
          )}
          {customer && (
            <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
              <span className="font-medium">{fullName(customer)}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => selectCustomer(null)}>
                Change
              </Button>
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
                <Input id="birthday" name="birthday" type="date" />
              </Field>
              <AddressFields />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status" htmlFor="status">
              <select id="status" name="status" defaultValue={lead?.status ?? "LEAD"} className={selectClass}>
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {LEAD_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Current ISP" htmlFor="existingIspId">
              <select id="existingIspId" value={existingIspId} onChange={(e) => setExistingIspId(e.target.value)} className={selectClass}>
                <option value="">None / unknown</option>
                {lead?.existingIspId && !isps.data?.some((i) => i.id === lead.existingIspId) && (
                  <option value={lead.existingIspId}>Previously selected ISP</option>
                )}
                {isps.data?.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="External agent" htmlFor="externalAgentId">
              <select id="externalAgentId" value={externalAgentId} onChange={(e) => setExternalAgentId(e.target.value)} className={selectClass}>
                <option value="">None</option>
                {lead?.externalAgentId && !externalAgents.data?.some((a) => a.id === lead.externalAgentId) && (
                  <option value={lead.externalAgentId}>Previously selected external agent</option>
                )}
                {externalAgents.data?.map((agent) => (
                  <option key={agent.id} value={agent.id}>{fullName(agent)}</option>
                ))}
              </select>
            </Field>
            {pickAgent && (
              <Field label="Agent" htmlFor="agentId" className="sm:col-span-2">
                <select id="agentId" name="agentId" defaultValue={lead?.agentId ?? ""} className={selectClass}>
                  <option value="">No agent</option>
                  {agents.data?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.firstName} {a.lastName}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <Field label="Remarks" htmlFor="remarks">
            <Textarea id="remarks" name="remarks" rows={3} maxLength={2000} defaultValue={lead?.remarks ?? ""} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending || recover.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="lead-form" disabled={save.isPending || recover.isPending || submissionConflict}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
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
  const referenceQuery = qs({ tenantId: lead.tenantId });
  const plans = useQuery({ queryKey: ["plans", lead.tenantId], queryFn: () => api<Plan[]>("GET", `/plans${referenceQuery}`) });
  const sources = useQuery({ queryKey: ["sales-sources", lead.tenantId], queryFn: () => api<Named[]>("GET", `/sales-sources${referenceQuery}`) });
  const files = useKycFiles(lead.customerId);
  const plan = plans.data?.find((p) => p.id === planId);
  const missing = plan?.requiredKycKinds.filter((k) => !files.data?.some((f) => f.kind === k)) ?? [];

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
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not close the deal"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const serviceProvinceCode = String(form.get("provinceCode") ?? "");
    const serviceCityCode = String(form.get("cityCode") ?? "");
    const serviceBarangayCode = String(form.get("barangayCode") ?? "");
    const serviceStreet = String(form.get("street") ?? "").trim();
    if (alternateAddress && (!serviceProvinceCode || !serviceCityCode || !serviceBarangayCode)) {
      return setError("Pick the province, city and barangay of the service address.");
    }
    if (alternateAddress && (!serviceStreet || serviceStreet.length > 300)) {
      return setError("Enter a street address of up to 300 characters.");
    }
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
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Close deal</DialogTitle>
          <DialogDescription>{fullName(lead.customer)} · creates an activation job order for verification.</DialogDescription>
        </DialogHeader>
        <form id="close-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <ErrorAlert error={error} />
          </div>
          <Field label="Plan" htmlFor="planId">
            <select id="planId" required value={planId} onChange={(e) => setPlanId(e.target.value)} className={selectClass}>
              <option value="">Choose a plan</option>
              {plans.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.family} · {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sales source" htmlFor="salesSourceId">
            <select id="salesSourceId" name="salesSourceId" required defaultValue="" className={selectClass}>
              <option value="" disabled>
                Choose a source
              </option>
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Installation type" htmlFor="installationType">
            <Input id="installationType" name="installationType" required maxLength={100} placeholder="e.g. New installation" />
          </Field>
          <Field label="Closed at" htmlFor="closedDealAt">
            <Input id="closedDealAt" name="closedDealAt" type="datetime-local" required defaultValue={nowLocalInput()} />
          </Field>
          <Field label="Installation schedule (optional)" htmlFor="installationSchedule">
            <Input id="installationSchedule" name="installationSchedule" type="datetime-local" />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox checked={complementary} onCheckedChange={(v) => setComplementary(v === true)} /> Complementary
          </label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="mb-1.5 text-sm font-medium">Service address</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="serviceAddress" checked={!alternateAddress} onChange={() => setAlternateAddress(false)} />
              The customer&apos;s address
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" name="serviceAddress" checked={alternateAddress} onChange={() => setAlternateAddress(true)} />
              Another address
            </label>
            {alternateAddress && (
              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <AddressFields />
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
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="close-form" disabled={save.isPending || !plan || missing.length > 0}>
            {missing.length ? `${missing.length} KYC file${missing.length > 1 ? "s" : ""} missing` : save.isPending ? "Saving…" : "Close deal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
