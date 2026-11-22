"use client";

import { CUSTOMER_STATUS_LABEL, CUSTOMER_STATUSES } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { qs } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Customer, Person } from "@/lib/types";

const TEXT_FIELDS = [
  "firstName",
  "middleName",
  "lastName",
  "birthday",
  "email",
  "mobileNumber",
  "province",
  "city",
  "barangay",
  "street",
  "accountNumber",
  "creditLimit",
  "paymentTerms",
  "taxId",
  "assignedToId",
  "status",
] as const;

export function Field({ label, htmlFor, children, className = "" }: { label: string; htmlFor: string; children: ReactNode; className?: string }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export const selectClass =
  "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** Create or edit a customer. Empty optional fields are cleared on edit and left out on create. */
export function CustomerForm({
  open,
  onOpenChange,
  customer,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer?: Customer;
  onSaved?: (c: Customer) => void;
}) {
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [error, setError] = useState<string | null>(null);
  const people = useQuery({
    queryKey: ["people", tenantId],
    queryFn: () => api<Person[]>("GET", `/users/lookup${qs({ tenantId })}`),
    enabled: open,
  });

  const save = useMutation({
    mutationFn: (body: object) => (customer ? api<Customer>("PATCH", `/customers/${customer.id}`, body) : api<Customer>("POST", "/customers", body)),
    onSuccess: (saved) => {
      toast.success(customer ? "Customer updated" : "Customer created");
      void qc.invalidateQueries({ queryKey: ["customers"] });
      onSaved?.(saved);
      onOpenChange(false);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not save the customer"),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const body: Record<string, string | null> = {};
    for (const k of TEXT_FIELDS) {
      if (!form.has(k)) continue;
      const v = String(form.get(k)).trim();
      if (v) body[k] = v;
      else if (customer && k !== "firstName" && k !== "lastName" && k !== "status") body[k] = null;
    }
    // SUPER_ADMIN has no tenant and names the one they are working in (0004).
    if (!customer && tenantId) body.tenantId = tenantId;
    save.mutate(body);
  }

  const v = (k: keyof Customer) => (customer?.[k] as string | null | undefined) ?? "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{customer ? "Edit customer" : "New customer"}</DialogTitle>
          <DialogDescription>Name and contact details, address, and account terms.</DialogDescription>
        </DialogHeader>
        <form id="customer-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-6">
          {error && (
            <Alert variant="destructive" className="sm:col-span-6">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Field label="First name" htmlFor="firstName" className="sm:col-span-2">
            <Input id="firstName" name="firstName" required defaultValue={v("firstName")} />
          </Field>
          <Field label="Middle name" htmlFor="middleName" className="sm:col-span-2">
            <Input id="middleName" name="middleName" defaultValue={v("middleName")} />
          </Field>
          <Field label="Last name" htmlFor="lastName" className="sm:col-span-2">
            <Input id="lastName" name="lastName" required defaultValue={v("lastName")} />
          </Field>
          <Field label="Mobile number" htmlFor="mobileNumber" className="sm:col-span-2">
            <Input id="mobileNumber" name="mobileNumber" inputMode="tel" defaultValue={v("mobileNumber")} />
          </Field>
          <Field label="Email" htmlFor="email" className="sm:col-span-2">
            <Input id="email" name="email" type="email" defaultValue={v("email")} />
          </Field>
          <Field label="Birthday" htmlFor="birthday" className="sm:col-span-2">
            <Input id="birthday" name="birthday" type="date" defaultValue={v("birthday").slice(0, 10)} />
          </Field>
          <Field label="Province" htmlFor="province" className="sm:col-span-3">
            <Input id="province" name="province" defaultValue={v("province")} />
          </Field>
          <Field label="City / municipality" htmlFor="city" className="sm:col-span-3">
            <Input id="city" name="city" defaultValue={v("city")} />
          </Field>
          <Field label="Barangay" htmlFor="barangay" className="sm:col-span-3">
            <Input id="barangay" name="barangay" defaultValue={v("barangay")} />
          </Field>
          <Field label="Street" htmlFor="street" className="sm:col-span-3">
            <Input id="street" name="street" defaultValue={v("street")} />
          </Field>
          {customer && (
            <>
              <Field label="Status" htmlFor="status" className="sm:col-span-3">
                <select id="status" name="status" defaultValue={customer.status} className={selectClass}>
                  {CUSTOMER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {CUSTOMER_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Account number" htmlFor="accountNumber" className="sm:col-span-3">
                <Input id="accountNumber" name="accountNumber" defaultValue={v("accountNumber")} />
              </Field>
            </>
          )}
          <Field label="Credit limit (₱)" htmlFor="creditLimit" className="sm:col-span-2">
            <Input id="creditLimit" name="creditLimit" inputMode="decimal" pattern="\d{1,10}(\.\d{1,2})?" defaultValue={v("creditLimit")} />
          </Field>
          <Field label="Payment terms" htmlFor="paymentTerms" className="sm:col-span-2">
            <Input id="paymentTerms" name="paymentTerms" placeholder="e.g. Net 30" defaultValue={v("paymentTerms")} />
          </Field>
          <Field label="Tax ID / VAT" htmlFor="taxId" className="sm:col-span-2">
            <Input id="taxId" name="taxId" defaultValue={v("taxId")} />
          </Field>
          <Field label="Assigned to" htmlFor="assignedToId" className="sm:col-span-6">
            <select id="assignedToId" name="assignedToId" defaultValue={v("assignedToId")} className={selectClass}>
              <option value="">Nobody</option>
              {people.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName}
                </option>
              ))}
            </select>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="customer-form" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
