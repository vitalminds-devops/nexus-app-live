"use client";

import { EWT_RATES, type EwtRate } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CustomerCell, DateField, FormError, LogDialog, LogForm, LogTable, NotesField, OptionsError, Remarks, instant, text, useLogPage, type CustomerSummary } from "@/components/business-center/common";
import { useCollectionsScope } from "@/components/collections/scope";
import { Field } from "@/components/customer-form";
import { CustomerPicker } from "@/components/customer-picker";
import { PageHeader } from "@/components/page-header";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { dateTime, fullName, money, qs, toLocalInput } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, Named } from "@/lib/types";

interface Payment {
  id: string;
  customer: CustomerSummary;
  collectedAt: string;
  orNumber: string;
  amount: string;
  netAmount: string;
  ewtRate: EwtRate | null;
  paymentType: Named;
  bank: Named | null;
  ibasCode: Named | null;
  collector: { firstName: string; lastName: string };
  remarks: string | null;
}

interface PaymentOption extends Named {
  kind: "PAYMENT_TYPE" | "BANK" | "IBAS_CODE";
  requiresBank: boolean;
}

const path = "/payments";
const moneyPattern = "[0-9]{1,10}([.][0-9]{1,2})?";
const validMoney = new RegExp(`^${moneyPattern}$`);

function netPreview(amount: string, ewtRate: EwtRate | null) {
  if (!validMoney.test(amount) || Number(amount) <= 0) return null;
  const [pesos, fraction = ""] = amount.split(".");
  const cents = Number(pesos) * 100 + Number(fraction.padEnd(2, "0"));
  // The fractional tax in cents is cents × rate / 112. Round half up as the API does.
  const withheld = Math.floor((cents * (ewtRate ?? 0) + 56) / 112);
  return (cents - withheld) / 100;
}

export default function PaymentsPage() {
  const me = useMe();
  const { tenantId, timezone } = useCollectionsScope();
  const { list, cursor } = useLogPage<Payment>(path, { tenantId });
  const [edit, setEdit] = useState<Payment | "new" | null>(null);
  const writable = can(me, "COLLECTIONS", "U");

  return (
    <>
      <PageHeader title="Payments" actions={can(me, "COLLECTIONS", "C") &&
        <Button onClick={() => setEdit("new")}>New payment</Button>} />
      <LogTable label="Payments table" list={list} cursor={cursor} empty="No payments recorded."
        headings={["OR number", "Customer", "Collected", "Payment type", "Amount", "Net amount", "IBAS code", "Collector", "Remarks", ...(writable ? [""] : [])]}
        cells={(row) => [
          <span key="or" className="font-medium">{row.orNumber}</span>,
          <CustomerCell key="customer" customer={row.customer} />,
          dateTime(row.collectedAt, timezone),
          <div key="type">{row.paymentType.name}{row.bank && <div className="text-xs text-muted-foreground">{row.bank.name}</div>}</div>,
          <span key="amount" className="tabular-nums">{money(row.amount)}</span>,
          <span key="net" className="tabular-nums">{money(row.netAmount)}</span>,
          row.ibasCode?.name ?? "—",
          fullName(row.collector),
          <Remarks key="remarks" value={row.remarks} />,
          ...(writable ? [<Button key="edit" variant="outline" size="sm" onClick={() => setEdit(row)}>Edit payment</Button>] : []),
        ]} />
      {edit && <PaymentDialog row={edit === "new" ? undefined : edit} close={() => setEdit(null)} />}
    </>
  );
}

function PaymentDialog({ row, close }: { row?: Payment; close: () => void }) {
  const { tenantId } = useCollectionsScope();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const options = useQuery({
    queryKey: ["/payments/options", tenantId],
    queryFn: () => api<PaymentOption[]>("GET", `/payments/options${qs({ tenantId })}`),
  });

  return (
    <LogDialog title={row ? "Edit payment" : "New payment"} description="Record a customer's official receipt and collection amount." close={close}>
      {row ? <p className="text-sm font-medium">{fullName(row.customer)}</p> : (
        <Field label="Customer" htmlFor="payment-customer">
          <CustomerPicker id="payment-customer" value={customer} onChange={setCustomer} tenantId={tenantId} />
        </Field>
      )}
      <OptionsError options={options} />
      {options.isPending && <p className="text-sm text-muted-foreground">Loading payment options…</p>}
      {options.data && <PaymentFields row={row} customerId={customer?.id} options={options.data} close={close} />}
    </LogDialog>
  );
}

function PaymentFields({ row, customerId, options, close }: {
  row?: Payment; customerId?: string; options: PaymentOption[]; close: () => void;
}) {
  const [amount, setAmount] = useState(row?.amount ?? "");
  const [rate, setRate] = useState<EwtRate | null>(row?.ewtRate ?? null);
  const types = options.filter((item) => item.kind === "PAYMENT_TYPE");
  const banks = options.filter((item) => item.kind === "BANK");
  const codes = options.filter((item) => item.kind === "IBAS_CODE");
  const [typeId, setTypeId] = useState(row?.paymentType.id ?? "");
  const [bankId, setBankId] = useState(row?.bank?.id ?? "");
  const type = types.find((item) => item.id === typeId);
  const bankNeeded = !!type?.requiresBank;
  const showBank = bankNeeded || !!bankId;
  const missingOptions = !types.length || (bankNeeded && !banks.length);
  const net = netPreview(amount, rate);

  return (
    <LogForm path={row ? `${path}/${row.id}` : path} method={row ? "PATCH" : "POST"} close={close}
      disabled={missingOptions || (!row && !customerId) || net === null}
      refresh={["/collection-days"]} success="Payment saved."
      serialize={(form) => ({
        ...(row ? {} : { customerId }),
        collectedAt: row && text(form, "collectedAt") === toLocalInput(row.collectedAt) ? row.collectedAt : instant(form, "collectedAt"),
        orNumber: text(form, "orNumber"),
        amount,
        paymentTypeId: typeId,
        bankId: text(form, "bankId") || null,
        ibasCodeId: text(form, "ibasCodeId") || null,
        ewtRate: rate,
        remarks: text(form, "remarks") || null,
      })}>
      {missingOptions && <FormError>Ask a tenant administrator to configure payment types and required banks in Settings.</FormError>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="OR number" htmlFor="payment-or">
          <Input id="payment-or" name="orNumber" maxLength={50} pattern=".*\S.*" defaultValue={row?.orNumber} required />
        </Field>
        <DateField name="collectedAt" label="Collected at (local time)" value={row?.collectedAt} required now={!row} />
        <Field label="Amount (PHP)" htmlFor="payment-amount">
          <Input id="payment-amount" inputMode="decimal" pattern={moneyPattern} required value={amount} onChange={(event) => setAmount(event.target.value)} />
        </Field>
        <Field label="Withholding tax (EWT)" htmlFor="payment-ewt">
          <NativeSelect id="payment-ewt" className="w-full!" value={rate ?? ""} onChange={(event) => setRate((Number(event.target.value) || null) as EwtRate | null)}>
            <NativeSelectOption value="">None</NativeSelectOption>
            {EWT_RATES.map((item) => <NativeSelectOption key={item} value={item}>{item}%</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field label="Payment type" htmlFor="payment-type">
          <NativeSelect id="payment-type" className="w-full!" required value={type?.id ?? ""}
            onChange={(event) => { setTypeId(event.target.value); setBankId(""); }}>
            <NativeSelectOption value="">{row && !type ? `${row.paymentType.name} is inactive. Select a type.` : "Select a payment type"}</NativeSelectOption>
            {types.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        {showBank && (
          <Field label="Bank" htmlFor="payment-bank">
            <NativeSelect id="payment-bank" name="bankId" className="w-full!" required={bankNeeded}
              value={banks.some((item) => item.id === bankId) ? bankId : ""} onChange={(event) => setBankId(event.target.value)}>
              <NativeSelectOption value="">{bankNeeded ? "Select a bank" : "No bank"}</NativeSelectOption>
              {banks.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
        )}
        <Field label="IBAS code" htmlFor="payment-code">
          <NativeSelect id="payment-code" name="ibasCodeId" className="w-full!" defaultValue={codes.some((item) => item.id === row?.ibasCode?.id) ? row?.ibasCode?.id : ""}>
            <NativeSelectOption value="">No code</NativeSelectOption>
            {codes.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      </div>
      <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm font-medium">
        <label htmlFor="payment-net">Net amount</label>
        <output id="payment-net" htmlFor="payment-amount payment-ewt" className="tabular-nums">{money(net)}</output>
      </div>
      <NotesField value={row?.remarks} />
    </LogForm>
  );
}
