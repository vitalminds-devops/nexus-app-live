"use client";

import { CUSTOMER_STATUS_LABEL, CUSTOMER_STATUSES, type DuplicateMatch } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { AddressFields } from "@/components/address-fields";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DatePicker } from "@/components/date-picker";
import { DuplicateCustomerDialog } from "@/components/duplicate-customer-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field as FormField, FieldError, FieldLabel } from "@/components/ui/field";
import { api, ApiError } from "@/lib/api";
import { checkDuplicates } from "@/lib/duplicate-check";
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
  "provinceCode",
  "cityCode",
  "barangayCode",
  "street",
  "accountNumber",
  "creditLimit",
  "paymentTerms",
  "taxId",
  "assignedToId",
  "status",
] as const;

/** `error` shows under the control as `${htmlFor}-error`; the control sets aria-invalid and aria-describedby itself. */
export function Field({ label, htmlFor, children, className = "", error }: { label: string; htmlFor: string; children: ReactNode; className?: string; error?: string }) {
  return (
    <FormField data-invalid={error ? true : undefined} className={`w-auto! gap-1.5! ${className}`}>
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {children}
      {error && <FieldError id={`${htmlFor}-error`}>{error}</FieldError>}
    </FormField>
  );
}

/**
 * Create or edit a customer. Empty optional fields are cleared on edit and left out on create.
 * Create warns about a probable duplicate first (0007); `onUseExisting` gets the customer picked instead of saving.
 */
export function CustomerForm({
  open,
  onOpenChange,
  customer,
  onSaved,
  onUseExisting,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer?: Customer;
  onSaved?: (c: Customer) => void;
  onUseExisting?: (c: Customer) => void;
}) {
  const qc = useQueryClient();
  const { tenantId } = useSession();
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const [checking, setChecking] = useState(false);
  const [duplicates, setDuplicates] = useState<{ body: object; matches: DuplicateMatch[] } | null>(null);
  const usedExisting = useRef(false);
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
    onSettled: () => { busy.current = false; },
  });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError(null);
    const form = new FormData(e.currentTarget);
    const body: Record<string, string | null> = {};
    for (const k of TEXT_FIELDS) {
      if (!form.has(k)) continue;
      const v = String(form.get(k)).trim();
      if (v) body[k] = v;
      else if (customer && k !== "firstName" && k !== "lastName" && k !== "status") body[k] = null;
    }
    // An imported text-only address stays as it is until a province is picked.
    if (customer && !customer.provinceCode && !body.provinceCode) for (const k of ["provinceCode", "cityCode", "barangayCode"]) delete body[k];
    // SUPER_ADMIN has no tenant and names the one they are working in (0004).
    if (!customer && tenantId) body.tenantId = tenantId;
    if (!customer) {
      setChecking(true);
      const matches = await checkDuplicates(body);
      setChecking(false);
      if (matches.length) {
        busy.current = false;
        usedExisting.current = false;
        setDuplicates({ body, matches });
        return;
      }
    }
    save.mutate(body);
  }

  function saveAnyway(body: object) {
    if (busy.current) return;
    busy.current = true;
    save.mutate(body);
  }

  const v = (k: keyof Customer) => (customer?.[k] as string | null | undefined) ?? "";
  return (
    // Not closable during the check: it would then save a customer the user had cancelled.
    <Dialog open={open} onOpenChange={(next) => !checking && onOpenChange(next)}>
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
            <DatePicker id="birthday" name="birthday" defaultValue={v("birthday").slice(0, 10)} clearable years={[1900, new Date().getFullYear()]} className="w-full" />
          </Field>
          <AddressFields value={customer} className="sm:col-span-3" />
          {customer && (
            <>
              <Field label="Status" htmlFor="status" className="sm:col-span-3">
                <NativeSelect id="status" name="status" defaultValue={customer.status} className="w-full!">
                  {CUSTOMER_STATUSES.map((s) => (
                    <NativeSelectOption key={s} value={s}>
                      {CUSTOMER_STATUS_LABEL[s]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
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
            <NativeSelect id="assignedToId" name="assignedToId" defaultValue={v("assignedToId")} className="w-full!">
              <NativeSelectOption value="">Nobody</NativeSelectOption>
              {people.data?.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.firstName} {p.lastName}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={checking} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="customer-form" disabled={checking || save.isPending}>
            {checking ? "Checking…" : save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
      {duplicates && (
        <DuplicateCustomerDialog
          matches={duplicates.matches}
          onUse={(existing) => {
            usedExisting.current = true;
            setDuplicates(null);
            onOpenChange(false);
            onUseExisting?.(existing);
          }}
          onSaveAnyway={() => saveAnyway(duplicates.body)}
          onBack={() => setDuplicates(null)}
          // After "Use this customer" the form is closing too: the caller decides where focus goes.
          returnFocus={() => (usedExisting.current ? null : document.getElementById("firstName"))}
        />
      )}
    </Dialog>
  );
}
