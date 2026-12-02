"use client";

import { CREATE_DISPATCH_ROLES, JOB_ORDER_TYPE_LABEL, JOB_ORDER_TYPES, type JobOrderType } from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AddressFields } from "@/components/address-fields";
import { Field, selectClass } from "@/components/customer-form";
import { CustomerPicker } from "@/components/customer-picker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { fromLocalInput, fullName } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Customer, JobOrderSummary } from "@/lib/types";

/** Every type except ACTIVATION: a close deal goes through Sales (Pipeline → close deal). */
const TYPES = JOB_ORDER_TYPES.filter((t) => t !== "ACTIVATION");

/** Same roles as the server's check for job orders that start in Dispatch (0002). */
export function useCanCreateJobOrder() {
  return CREATE_DISPATCH_ROLES.includes(useMe().role);
}

const addressOf = (c: Customer) => [c.street, c.barangay, c.city, c.province].filter(Boolean).join(", ");

/**
 * Open a job order that isn't a close deal: repair, pull-out, relocation and the rest. It starts in For dispatch.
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
  const qc = useQueryClient();
  const [customer, setCustomer] = useState<Customer | null>(fixed ?? null);
  const [type, setType] = useState<JobOrderType | "">("");
  const [elsewhere, setElsewhere] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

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
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || undefined;
    // Another address needs the whole PSGC chain; the customer's is used otherwise (the server's default).
    if (elsewhere && !text("barangayCode")) return setProblem("Pick the province, city and barangay of the service address.");
    setProblem(null);
    save.mutate({
      type,
      customerId: customer.id,
      installationSchedule: fromLocalInput(String(form.get("schedule") ?? "")),
      dispatchRemarks: text("dispatchRemarks"),
      ...(elsewhere && {
        serviceProvinceCode: text("provinceCode"),
        serviceCityCode: text("cityCode"),
        serviceBarangayCode: text("barangayCode"),
        serviceStreet: text("street"),
      }),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>New job order</DialogTitle>
        <DialogDescription>A repair, pull-out, relocation or other field job for an existing customer. It goes to Dispatch.</DialogDescription>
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
        <select id="jo-type" required value={type} onChange={(e) => setType(e.target.value as JobOrderType)} className={selectClass}>
          <option value="">Choose…</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {JOB_ORDER_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium">Service address</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="where" className="mt-1" checked={!elsewhere} onChange={() => setElsewhere(false)} />
          <span>
            The customer&apos;s address
            {customer && <span className="block text-muted-foreground">{addressOf(customer) || "No address on file"}</span>}
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="where" checked={elsewhere} onChange={() => setElsewhere(true)} />
          Another address (relocation, site transfer)
        </label>
      </fieldset>
      {elsewhere && (
        <div className="grid gap-4 sm:grid-cols-2">
          <AddressFields />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="jo-schedule">Schedule (optional)</Label>
        <Input id="jo-schedule" name="schedule" type="datetime-local" />
      </div>
      <Field label="Remarks for dispatch" htmlFor="jo-remarks">
        <Textarea id="jo-remarks" name="dispatchRemarks" maxLength={2000} placeholder="What the crew needs to know: the concern, access, contact person" />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!customer || !type || save.isPending}>
          Create job order
        </Button>
      </DialogFooter>
    </form>
  );
}
