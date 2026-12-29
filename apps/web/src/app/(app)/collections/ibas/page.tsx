"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FormError, LogTable, useLogPage } from "@/components/business-center/common";
import { CollectionDate, useCollectionsScope } from "@/components/collections/scope";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { money, qs, today } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";

interface IbasRow {
  id: string;
  accountNumber: string | null;
  receiptNumber: string | null;
  subscriberName: string | null;
  collectorName: string | null;
  paymentMethod: string | null;
  amount: string;
}

interface ImportResult {
  rowCount: number;
  skippedCount: number;
}

export default function IbasPage() {
  const { timezone } = useCollectionsScope();
  const [day, setDay] = useState(() => today(timezone));
  return (
    <>
      <PageHeader title="IBAS imports" />
      <CollectionDate day={day} onChange={setDay} />
      {day && <IbasDay key={day} day={day} />}
    </>
  );
}

function IbasDay({ day }: { day: string }) {
  const me = useMe();
  const { tenantId } = useCollectionsScope();
  const qc = useQueryClient();
  const { list, cursor } = useLogPage<IbasRow>("/ibas-rows", { tenantId, collectedOn: day });
  const uploading = useRef(false);
  const upload = useMutation({
    mutationFn: (body: FormData) => api<ImportResult>("POST", `/ibas-imports${qs({ tenantId })}`, body),
    onSuccess: async () => {
      cursor.reset();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["/ibas-rows"] }),
        qc.invalidateQueries({ queryKey: ["/collection-days"] }),
      ]);
    },
    onSettled: () => { uploading.current = false; },
  });
  const settled = upload.isSuccess || upload.isError;
  // The form is disabled while it uploads, which drops keyboard focus to the page.
  useEffect(() => {
    // A fast refusal re-enables the form before the browser drops focus, so the submit button can still hold it.
    const active = document.activeElement;
    if (settled && (active === document.body || (active instanceof HTMLButtonElement && active.type === "submit" && active.form?.contains(document.getElementById("ibas-file"))))) document.getElementById("ibas-file")?.focus();
  }, [settled]);
  return (
    <div className="space-y-6">
      {can(me, "COLLECTIONS", "C") && (
        <Card className="gap-3 p-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
            event.preventDefault();
            if (uploading.current) return;
            const form = event.currentTarget;
            const body = new FormData(form);
            body.set("collectedOn", day);
            uploading.current = true;
            upload.mutate(body, { onSuccess: () => form.reset() });
          }}>
            <Field label="IBAS file (CSV or Excel)" htmlFor="ibas-file">
              <Input id="ibas-file" name="file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required disabled={upload.isPending} />
            </Field>
            <Button type="submit" disabled={upload.isPending}>{upload.isPending ? "Importing…" : "Import file"}</Button>
          </form>
          {upload.isError && <FormError>{upload.error.message}</FormError>}
          {upload.data && <p role="status" className="text-sm">Imported {upload.data.rowCount.toLocaleString()} · Skipped {upload.data.skippedCount.toLocaleString()} {upload.data.skippedCount === 1 ? "duplicate" : "duplicates"}</p>}
        </Card>
      )}
      <section aria-labelledby="ibas-rows">
        <h2 id="ibas-rows" className="mb-3 font-semibold">Imported rows</h2>
        <LogTable label="IBAS rows table" list={list} cursor={cursor} empty="No IBAS rows for this day."
          headings={["Account", "Receipt", "Subscriber", "Collector", "Payment method", "Amount"]}
          cells={(row) => [
            row.accountNumber ?? "—",
            row.receiptNumber ?? "—",
            row.subscriberName ?? "—",
            row.collectorName ?? "—",
            row.paymentMethod ?? "—",
            <span key="amount" className="tabular-nums">{money(row.amount)}</span>,
          ]} />
      </section>
    </div>
  );
}
