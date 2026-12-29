"use client";

import {
  CREATE_DISPATCH_ROLES,
  JOB_ORDER_SOURCE_LABEL,
  JOB_ORDER_SOURCES,
  JOB_ORDER_TYPE_LABEL,
  JOB_ORDER_TYPES,
  type JobOrderSource,
  type JobOrderType,
  type Role,
} from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AddressFields } from "@/components/address-fields";
import { Field } from "@/components/customer-form";
import { DateTimePicker } from "@/components/date-picker";
import { CustomerPicker } from "@/components/customer-picker";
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
import { fromLocalInput, fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, JobOrderSummary, Plan } from "@/lib/types";

/** Activation comes first, as an instant install; a close deal still goes through Sales (Pipeline → close deal). */
export const TYPES: readonly JobOrderType[] = ["ACTIVATION", ...JOB_ORDER_TYPES.filter((t) => t !== "ACTIVATION")];
export const typeLabel = (t: JobOrderType) => (t === "ACTIVATION" ? "Activation (instant install)" : JOB_ORDER_TYPE_LABEL[t]);

interface SalesSource {
  id: string;
  name: string;
  roles: Role[];
}
/** Same rule as the server: an empty list means every role; admins may use any source. */
const sourceAllowed = (s: SalesSource, role: Role) => !s.roles.length || role === "ADMIN" || role === "SUPER_ADMIN" || s.roles.includes(role);

/** Same roles as the server's check for job orders that start in Dispatch (0002). */
export function useCanCreateJobOrder() {
  return CREATE_DISPATCH_ROLES.includes(useMe().role);
}

export const addressOf = (c: Customer) => [c.street, c.barangay, c.city, c.province].filter(Boolean).join(", ");

/** The POST /job-orders body from the form, or the message to show when the service address is incomplete. */
export function jobOrderBody({ customer, type, source, elsewhere, instant, form }: { customer: Customer; type: JobOrderType; source: JobOrderSource; elsewhere: boolean; instant: boolean; form: FormData }): Record<string, unknown> | string {
  const text = (name: string) => String(form.get(name) ?? "").trim() || undefined;
  // Another address needs the whole PSGC chain; the customer's is used otherwise (the server's default).
  if (elsewhere && !text("barangayCode")) return "Pick the province, city and barangay of the service address.";
  return {
    type,
    customerId: customer.id,
    source,
    convergeJoNumber: text("convergeJoNumber"),
    installationSchedule: fromLocalInput(String(form.get("schedule") ?? "")),
    dispatchRemarks: text("dispatchRemarks"),
    ...(instant && {
      instantInstall: true,
      planId: text("planId"),
      salesSourceId: text("salesSourceId"),
      installationType: text("installationType"),
      isComplementary: form.get("isComplementary") === "on",
    }),
    ...(elsewhere && {
      serviceProvinceCode: text("provinceCode"),
      serviceCityCode: text("cityCode"),
      serviceBarangayCode: text("barangayCode"),
      serviceStreet: text("street"),
    }),
  };
}

/**
 * Open a job order that isn't a close deal: an instant-install activation, a repair, pull-out, relocation and the rest.
 * It starts in For dispatch. An instant install asks for what a close deal does except the closed-at time (0002).
 * `customer` fixes the customer (from their panel); otherwise the dialog searches for one.
 */
export function NewJobOrderDialog({
  open,
  onOpenChange,
  customer,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer?: Customer;
  onCreated: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {open && <NewJobOrderForm fixed={customer} onDone={() => onOpenChange(false)} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  );
}

function NewJobOrderForm({ fixed, onDone, onCreated }: { fixed?: Customer; onDone: () => void; onCreated: (id: string) => void }) {
  const me = useMe();
  const qc = useQueryClient();
  const [customer, setCustomer] = useState<Customer | null>(fixed ?? null);
  const [type, setType] = useState<JobOrderType | "">("");
  const [source, setSource] = useState<JobOrderSource>("INTERNAL");
  // null: unknown, the KYC read has not succeeded.
  const [kycMissing, setKycMissing] = useState<number | null>(0);
  const [elsewhere, setElsewhere] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Plans and sales sources are Sales reference data: offer the instant install only to roles that can read them.
  const types = can(me, "SALES", "R") ? TYPES : TYPES.filter((t) => t !== "ACTIVATION");
  const instant = type === "ACTIVATION";

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<JobOrderSummary>("POST", "/job-orders", body),
    onSuccess: (jo) => {
      toast.success(`${jo.joNumber} created, for dispatch`);
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      onDone();
      onCreated(jo.id);
    },
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!customer || !type) return;
    const built = jobOrderBody({ customer, type, source, elsewhere, instant, form: new FormData(e.currentTarget) });
    if (typeof built === "string") return setProblem(built);
    setProblem(null);
    save.mutate(built);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>New job order</DialogTitle>
        <DialogDescription>An instant install, repair, pull-out, relocation or other field job for an existing customer. It goes to Dispatch.</DialogDescription>
      </DialogHeader>
      {(problem || save.isError) && (
        <Alert variant="destructive">
          <AlertDescription>{problem ?? (save.error instanceof ApiError ? save.error.message : "Could not create the job order.")}</AlertDescription>
        </Alert>
      )}
      <Field label="Customer" htmlFor="jo-customer">
        {fixed ? (
          <p id="jo-customer" className="rounded-lg border px-3 py-2 text-sm">
            {fullName(fixed)}
            {fixed.accountNumber && <span className="text-muted-foreground"> · {fixed.accountNumber}</span>}
          </p>
        ) : (
          <CustomerPicker id="jo-customer" value={customer} onChange={setCustomer} />
        )}
      </Field>
      <Field label="Type" htmlFor="jo-type">
        <NativeSelect id="jo-type" required value={type} onChange={(e) => setType(e.target.value as JobOrderType)} className="w-full!">
          <NativeSelectOption value="">Choose…</NativeSelectOption>
          {types.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {typeLabel(t)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {instant && <InstantInstallFields customer={customer} onKycMissing={setKycMissing} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Source" htmlFor="jo-source">
          <NativeSelect id="jo-source" value={source} onChange={(e) => setSource(e.target.value as JobOrderSource)} className="w-full!">
            {JOB_ORDER_SOURCES.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {JOB_ORDER_SOURCE_LABEL[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Converge JO number (optional)" htmlFor="jo-converge">
          <Input id="jo-converge" name="convergeJoNumber" maxLength={50} />
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend id="jo-service-address" className="mb-1.5 text-sm font-medium">Service address</legend>
        <RadioGroup
          aria-labelledby="jo-service-address"
          name="where"
          value={elsewhere ? "alternate" : "customer"}
          onValueChange={(value) => setElsewhere(value === "alternate")}
        >
          <div className="flex items-start gap-2">
            <RadioGroupItem id="jo-address-customer" value="customer" className="mt-1" />
            <Label htmlFor="jo-address-customer" className="block">
              The customer&apos;s address
              {customer && <span className="block text-muted-foreground">{addressOf(customer) || "No address on file"}</span>}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem id="jo-address-alternate" value="alternate" />
            <Label htmlFor="jo-address-alternate">Another address (relocation, site transfer)</Label>
          </div>
        </RadioGroup>
      </fieldset>
      {elsewhere && (
        <div className="grid gap-4 sm:grid-cols-2">
          <AddressFields />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="jo-schedule">Schedule (optional)</Label>
        <DateTimePicker id="jo-schedule" name="schedule" clearable />
      </div>
      <Field label="Remarks for dispatch" htmlFor="jo-remarks">
        <Textarea id="jo-remarks" name="dispatchRemarks" maxLength={2000} placeholder="What the crew needs to know: the concern, access, contact person" />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!customer || !type || (instant && kycMissing !== 0) || save.isPending}>
          {instant && kycMissing ? `${kycMissing} KYC file${kycMissing > 1 ? "s" : ""} missing` : "Create job order"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Plan, sales source, installation type and the plan's KYC checklist for an instant install (the server checks them too).
 * The form reads the fields by name; the plan is state because it drives the checklist, reported up as `onKycMissing`.
 */
export function InstantInstallFields({ customer, onKycMissing }: { customer: Customer | null; onKycMissing: (n: number | null) => void }) {
  const me = useMe();
  const [planId, setPlanId] = useState("");
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plan[]>("GET", "/plans") });
  const sources = useQuery({ queryKey: ["sales-sources"], queryFn: () => api<SalesSource[]>("GET", "/sales-sources") });
  const files = useKycFiles(customer?.id ?? "", !!customer);
  const plan = plans.data?.find((p) => p.id === planId);
  // Without a successful read the count is unknown, not "everything missing" (KycFiles shows the error).
  const missing = !plan?.requiredKycKinds.length ? 0 : files.isSuccess ? plan.requiredKycKinds.filter((k) => !files.data.some((f) => f.kind === k)).length : null;
  useEffect(() => {
    onKycMissing(missing);
    return () => onKycMissing(0);
  }, [missing, onKycMissing]);

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan" htmlFor="jo-plan">
          <NativeSelect id="jo-plan" name="planId" required value={planId} onChange={(e) => setPlanId(e.target.value)} className="w-full!">
            <NativeSelectOption value="">{plans.isPending ? "Loading plans…" : "Choose a plan"}</NativeSelectOption>
            {plans.data?.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.family} · {p.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Sales source" htmlFor="jo-sales-source">
          <NativeSelect id="jo-sales-source" name="salesSourceId" required defaultValue="" className="w-full!">
            <NativeSelectOption value="" disabled>
              {sources.isPending ? "Loading sources…" : "Choose a source"}
            </NativeSelectOption>
            {sources.data
              ?.filter((s) => sourceAllowed(s, me.role))
              .map((s) => (
                <NativeSelectOption key={s.id} value={s.id}>
                  {s.name}
                </NativeSelectOption>
              ))}
          </NativeSelect>
        </Field>
        <Field label="Installation type" htmlFor="jo-installation-type">
          <Input id="jo-installation-type" name="installationType" required maxLength={100} placeholder="e.g. New installation" />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <Checkbox name="isComplementary" /> Complementary
        </label>
      </div>
      {plan && customer && (
        <div className="space-y-2">
          <div className="text-sm font-medium">
            KYC documents for {plan.name}
            {plan.requiredKycKinds.length === 0 && <span className="font-normal text-muted-foreground"> · none required</span>}
          </div>
          {plan.requiredKycKinds.length > 0 && <KycFiles customerId={customer.id} required={plan.requiredKycKinds} />}
        </div>
      )}
    </div>
  );
}
