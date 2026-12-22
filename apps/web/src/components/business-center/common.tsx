"use client";

import { CALL_STATUSES, CALL_STATUS_LABEL, type CallStatus, type LogOptionKind } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { Field } from "@/components/customer-form";
import { DateTimePicker } from "@/components/date-picker";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollableTable } from "@/components/scrollable-table";
import { Textarea } from "@/components/ui/textarea";
import { InlineError, LoadError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import { useReturnFocus } from "@/lib/focus";
import { fromLocalInput, fullName, nowLocalInput, qs, toLocalInput } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, JobOrderSummary } from "@/lib/types";

export type CustomerSummary = Pick<Customer, "id" | "firstName" | "lastName" | "accountNumber" | "status">;
export type LinkedJobOrder = Pick<JobOrderSummary, "id" | "joNumber" | "status" | "type">;
export interface LogRow {
  id: string;
  createdBy: { firstName: string; lastName: string };
}

export interface LogOption {
  id: string;
  name: string;
  kind: LogOptionKind;
  isActive: boolean;
  forcesJobOrder: boolean;
  technicalActionIds: string[];
  nonTechnicalActionIds: string[];
}

export function useLogOptions(tenantId: string | undefined, enabled: boolean) {
  const me = useMe();
  const params = { tenantId: me.role === "SUPER_ADMIN" ? tenantId : undefined };
  return useQuery({
    queryKey: ["/log-options", params],
    queryFn: () => api<LogOption[]>("GET", `/log-options${qs(params)}`),
    enabled: enabled && (me.role !== "SUPER_ADMIN" || !!tenantId),
  });
}

export function useLogPage<T extends { id: string }>(path: string, filters: Parameters<typeof qs>[0] = {}) {
  const cursor = useCursor();
  const params = { ...filters, after: cursor.after, limit: PAGE_SIZE };
  const list = useQuery({
    queryKey: [path, params],
    queryFn: () => api<T[]>("GET", `${path}${qs(params)}`),
  });
  return { list, cursor };
}

export function LogTable<T extends { id: string }>({ list, cursor, headings, empty, cells, label }: {
  list: UseQueryResult<T[], Error>;
  cursor: ReturnType<typeof useCursor>;
  headings: string[];
  label: string;
  empty: string;
  cells: (row: T) => ReactNode[];
}) {
  const region = useRef<HTMLDivElement>(null);
  return (
    <div ref={region} tabIndex={-1} data-slot="log-table" className="outline-none">
      {list.isError ? <LoadError error={list.error} onRetry={() => { region.current?.focus(); void list.refetch(); }} /> : <>
      <Card className="overflow-hidden p-0">
        <ScrollableTable label={label}>
          <TableHeader>
            <TableRow>
              {headings.map((heading) => (
                <TableHead key={heading}>{heading || <span className="sr-only">Actions</span>}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isPending && (
              <TableRow><TableCell colSpan={headings.length}><Skeleton className="my-2 h-12 w-full" /></TableCell></TableRow>
            )}
            {list.data?.map((row) => (
              <TableRow key={row.id}>
                {cells(row).map((cell, index) => <TableCell key={headings[index]}>{cell}</TableCell>)}
              </TableRow>
            ))}
            {list.data?.length === 0 && (
              <TableRow><TableCell colSpan={headings.length} className="py-12 text-center text-muted-foreground">{empty}</TableCell></TableRow>
            )}
          </TableBody>
        </ScrollableTable>
      </Card>
      <CursorPager cursor={cursor} rows={list.data} />
      </>}
    </div>
  );
}

export function CustomerCell({ customer }: { customer: Pick<CustomerSummary, "firstName" | "lastName" | "accountNumber"> }) {
  return (
    <>
      <div className="font-medium">{fullName(customer)}</div>
      {customer.accountNumber && <div className="text-xs text-muted-foreground">{customer.accountNumber}</div>}
    </>
  );
}

export function Remarks({ value }: { value?: string | null }) {
  return <span className="block min-w-32 max-w-72 whitespace-pre-wrap wrap-anywhere">{value || "—"}</span>;
}

export function useCanWriteLogs() {
  const me = useMe();
  return me.role !== "DISPATCH" && can(me, "BUSINESS_CENTER", "C");
}

export function LogDialog({ title, description, close, children, fallback }: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
  /** Where focus goes on close when the opener has left the page (its row left a filtered list). */
  fallback?: () => HTMLElement | null | undefined;
}) {
  const returnFocus = useReturnFocus(fallback);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl *:min-w-0" {...returnFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function LogForm({ path, method = "POST", children, serialize, close, disabled, refresh = [], success = "Saved." }: {
  path: string;
  method?: "POST" | "PATCH";
  children: ReactNode;
  serialize: (form: FormData) => object | undefined;
  close: () => void;
  disabled?: boolean;
  refresh?: string[];
  success?: string;
}) {
  const qc = useQueryClient();
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const save = useMutation({
    mutationFn: (body: object) => api(method, path, body),
    onSuccess: async () => {
      toast.success(success);
      const collection = "/" + path.split("/")[1];
      // Close after the lists refresh, so focus never returns to a row that is about to leave its list.
      await Promise.all([collection, ...refresh].map((key) => qc.invalidateQueries({ queryKey: [key] })));
      // Dismissed while saving: `close` would now shut whatever dialog the page opened next.
      if (mounted.current) close();
    },
    onSettled: () => { saving.current = false; },
  });

  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (disabled || saving.current) return;
      const body = serialize(new FormData(event.currentTarget));
      if (!body) return;
      saving.current = true;
      save.mutate(body);
    }}>
      {save.isError && <FormError>{save.error.message}</FormError>}
      {children}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close} disabled={save.isPending}>Cancel</Button>
        <Button type="submit" disabled={disabled || save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
      </DialogFooter>
    </form>
  );
}

/** A failed log-options read inside a dialog: the error with Retry, focus kept in the dialog while it reloads. */
export function OptionsError({ options }: { options: UseQueryResult<unknown, Error> }) {
  const wrapper = useRef<HTMLDivElement>(null);
  if (!options.isError) return null;
  return (
    <div ref={wrapper}>
      <InlineError error={options.error} onRetry={() => void options.refetch()} focusAfter={() => wrapper.current?.closest<HTMLElement>("[role=dialog]")} />
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return <Alert variant="destructive"><AlertDescription>{children}</AlertDescription></Alert>;
}

export function text(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

export function instant(form: FormData, name: string) {
  return fromLocalInput(text(form, name));
}

export function DateField({ name, label, value, required, now }: {
  name: string;
  label: string;
  value?: string | null;
  required?: boolean;
  now?: boolean;
}) {
  const id = useId();
  const me = useMe();
  const inputZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const showZone = me.tenant?.timezone !== inputZone;
  return (
    <Field label={label} htmlFor={id}>
      <DateTimePicker id={id} name={name} clearable={!required} defaultValue={value ? toLocalInput(value) : now ? nowLocalInput() : ""} />
      {showZone && <span className="text-xs text-muted-foreground">{inputZone}</span>}
    </Field>
  );
}

export function NotesField({ name = "remarks", label = "Remarks", value, required }: {
  name?: string;
  label?: string;
  value?: string | null;
  required?: boolean;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <Textarea id={id} name={name} defaultValue={value ?? ""} maxLength={2000} required={required} />
    </Field>
  );
}

export function CallFields({ status, onStatus }: { status: CallStatus | ""; onStatus: (status: CallStatus | "") => void }) {
  const id = useId();
  return (
    <>
      <Field label="Call outcome" htmlFor={id}>
        <NativeSelect id={id} name="callStatus" required className="w-full!" value={status} onChange={(e) => onStatus(e.target.value as CallStatus | "")}>
          <NativeSelectOption value="">Select an outcome</NativeSelectOption>
          {CALL_STATUSES.map((outcome) => <NativeSelectOption key={outcome} value={outcome}>{CALL_STATUS_LABEL[outcome]}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField name="calledAt" label="Call started" required now />
        <DateField name="endedAt" label="Call ended" />
      </div>
    </>
  );
}
