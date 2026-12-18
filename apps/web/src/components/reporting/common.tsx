"use client";

import { useQuery } from "@tanstack/react-query";
import { Fragment, useId, type ReactNode } from "react";
import { Field } from "@/components/customer-form";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollableTable } from "@/components/scrollable-table";
import { LoadError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import { today } from "@/lib/format";
import { useMe, useSession } from "@/lib/session";
import type { Tenant } from "@/lib/types";

export interface ReportingScope {
  tenantId?: string;
  timezone: string;
}

export function ReportingTenant({ title, children }: {
  title: string;
  children: (scope: ReportingScope) => ReactNode;
}) {
  const me = useMe();
  const { tenantId } = useSession();
  const platform = me.role === "SUPER_ADMIN";
  const tenants = useQuery({
    queryKey: ["tenants"],
    queryFn: () => api<Tenant[]>("GET", "/tenants"),
    enabled: platform && !!tenantId,
  });
  const tenant = platform ? tenants.data?.find((item) => item.id === tenantId) : me.tenant;
  if (!tenantId) return <PageHeader title={title} description="Choose a tenant from the sidebar." />;
  if (platform && tenants.isError) return <LoadError error={tenants.error} onRetry={() => void tenants.refetch()} />;
  if (!tenant) return <p role="status" className="text-sm text-muted-foreground">{tenants.isPending ? "Loading tenant…" : "Choose an available tenant from the sidebar."}</p>;
  return (
    <Fragment key={tenant.id}>
      {children({ tenantId: platform ? tenant.id : undefined, timezone: tenant.timezone })}
    </Fragment>
  );
}

export interface DateRange { from: string; to: string }

export function monthToDate(timezone: string): DateRange {
  const to = today(timezone);
  return { from: `${to.slice(0, 7)}-01`, to };
}

export function DateRangeFields({ initial }: { initial: DateRange }) {
  const id = useId();
  return (
    <>
      <Field label="From" htmlFor={`${id}-from`}>
        <Input id={`${id}-from`} name="from" type="date" max="9999-12-31" defaultValue={initial.from} required />
      </Field>
      <Field label="To" htmlFor={`${id}-to`}>
        <Input id={`${id}-to`} name="to" type="date" max="9999-12-31" defaultValue={initial.to} required />
      </Field>
    </>
  );
}

export function readRange(form: FormData): DateRange {
  return { from: String(form.get("from")), to: String(form.get("to")) };
}

export function rangeError({ from, to }: DateRange) {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  if (!(days >= 1)) return "Choose an end date on or after the start date.";
  if (days > 366) return "Choose a date range of at most 366 days.";
  return "";
}

export function ReportingTable({ title, headings, rows, empty = "No data for this period." }: {
  title: string;
  headings: string[];
  rows: { key: string; cells: ReactNode[] }[];
  empty?: string;
}) {
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        <ScrollableTable label={`${title} table`} aria-label={title}>
          <TableHeader><TableRow>{headings.map((heading) => <TableHead key={heading}>{heading || <span className="sr-only">Actions</span>}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {rows.map(({ key, cells }) => (
              <TableRow key={key}>{cells.map((cell, index) => <TableCell key={headings[index]} className="tabular-nums">{cell}</TableCell>)}</TableRow>
            ))}
            {rows.length === 0 && <TableRow><TableCell colSpan={headings.length} className="py-8 text-center text-muted-foreground">{empty}</TableCell></TableRow>}
          </TableBody>
        </ScrollableTable>
      </CardContent>
    </Card>
  );
}
