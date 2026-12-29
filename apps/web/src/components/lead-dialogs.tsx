"use client";

import { LEAD_STATUS_LABEL, LEAD_STATUSES, type DuplicateMatch } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AddressFields, type AddressErrors } from "@/components/address-fields";
import { DatePicker, DateTimePicker } from "@/components/date-picker";
import { Field } from "@/components/customer-form";
import { CustomerPicker } from "@/components/customer-picker";
import { DuplicateCustomerDialog } from "@/components/duplicate-customer-dialog";
import { KycFiles, useKycFiles } from "@/components/kyc-files";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { checkDuplicates } from "@/lib/duplicate-check";
import { useReturnFocus } from "@/lib/focus";
import { fromLocalInput, fullName, nowLocalInput, qs } from "@/lib/format";
import { useMe, useSession } from "@/lib/session";
import type { Customer, Lead, Named, Person, Plan } from "@/lib/types";

function ErrorAlert({ error, id }: { error: string | null; id?: string }) {
  return error ? (
    <Alert variant="destructive">
      <AlertDescription id={id}>{error}</AlertDescription>
    </Alert>
  ) : null;
}

/** New lead (pick a customer or add a prospect) or edit an open lead. Agents always own their leads (server rule). */
export function LeadDialog({ lead, onClose }: { lead?: Lead; onClose: () => void }) {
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
export function CloseDealDialog({ lead, onClose, onClosed }: { lead: Lead; onClose: () => void; onClosed: (jobOrderId: string) => void }) {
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
  // The pill is grey and aria-disabled (not disabled) until the plan and its KYC are valid, so Enter reaches submit(), which ignores it.
  const invalid = !plan || !kycKnown || missing.length > 0;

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
    if (saving.current || invalid) return;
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
          <Button type="submit" form="close-form" disabled={save.isPending} aria-disabled={invalid || undefined} className="rounded-full aria-disabled:cursor-not-allowed aria-disabled:bg-muted aria-disabled:text-muted-foreground">
            {missing.length ? `${missing.length} KYC file${missing.length > 1 ? "s" : ""} missing` : save.isPending ? "Saving…" : "Close deal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
