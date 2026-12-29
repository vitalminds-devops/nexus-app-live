"use client";

import { CUSTOMER_STATUS_LABEL, CUSTOMER_STATUSES, type CustomerStatus } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, CircleDashed, TriangleAlert, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { CustomerForm } from "@/components/customer-form";
import { CustomerStatusGlyph } from "@/components/customer-status";
import { FacetFilter } from "@/components/facet-filter";
import { KpiStrip, type KpiItem } from "@/components/kpi-strip";
import { ListToolbar } from "@/components/list-toolbar";
import { useCanCreateJobOrder } from "@/components/new-job-order";
import { PageHeader } from "@/components/page-header";
import { RowActions } from "@/components/row-actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { date, fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer } from "@/lib/types";

export default function CustomersPage() {
  return (
    // useSearchParams needs a boundary under Cache Components.
    <Suspense>
      <Customers />
    </Suspense>
  );
}

function Customers() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  // Search and status live in the URL so the detail page's back crumb restores them.
  const status = CUSTOMER_STATUSES.find((s) => s === params.get("status"));
  const [search, setSearch] = useState(params.get("q") ?? "");
  const q = search.trim();
  const cursor = useCursor();
  const [editing, setEditing] = useState<Customer | null>(null);
  const canCreateJo = useCanCreateJobOrder();
  const canEdit = can(me, "JOB_ORDERS", "U");
  const region = useRef<HTMLDivElement>(null);
  const tz = me.tenant?.timezone;
  const filtered = Boolean(q || status);

  const set = (next: { q?: string; status?: CustomerStatus }) => {
    cursor.reset();
    router.replace(`/customers${qs(next)}`, { scroll: false });
  };

  const list = useQuery({
    queryKey: ["customers", q, status, cursor.after],
    queryFn: () => api<Customer[]>("GET", `/customers${qs({ q, status, after: cursor.after, limit: PAGE_SIZE })}`),
  });
  // Counts of the rows on this page until the summary endpoints arrive.
  const n = (...s: CustomerStatus[]) => list.data?.filter((c) => s.includes(c.status)).length ?? 0;
  const kpis: KpiItem[] = [
    { icon: Users, label: "All customers", value: list.data?.length ?? 0, note: "On this page" },
    { icon: Check, label: "Active", value: n("ACTIVE"), note: "Subscribers in service" },
    { icon: CircleDashed, label: "Prospects", value: n("PROSPECT"), note: "Not yet subscribed" },
    { icon: TriangleAlert, label: "ADS and PDS", value: n("ADS", "PDS"), note: "Accounts to follow up" },
  ];
  const back = qs({ q, status });

  return (
    <>
      <PageHeader
        title="Customers"
        description="Prospects and subscribers: contact details, account terms, job orders and KYC documents."
        actions={can(me, "JOB_ORDERS", "C") && <NewCustomer onSaved={(c) => router.push(`/customers/${c.id}`)} />}
      />
      {!list.isError && <KpiStrip items={kpis} loading={list.isPending} />}
      <ListToolbar
        search={{ value: search, onChange: (v) => { setSearch(v); set({ q: v.trim(), status }); }, placeholder: "Search customers" }}
        facets={<>
          <FacetFilter label="Status" value={status} onChange={(s) => set({ q, status: s })} options={CUSTOMER_STATUSES.map((v) => ({ value: v, label: CUSTOMER_STATUS_LABEL[v] }))} />
          {filtered && (
            <Button variant="ghost" onClick={() => { setSearch(""); set({}); }}>
              <X /> Clear filters
            </Button>
          )}
        </>}
      />

      <div ref={region} tabIndex={-1} className="outline-none">
        {list.isPending && <p role="status" className="sr-only">Loading customers</p>}
        {list.isError && (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Could not load customers</AlertTitle>
            <AlertDescription>
              <p>{list.error.message}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => {
                document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
                void list.refetch();
              }}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="h-10 pl-4">Customer</TableHead>
                <TableHead className="hidden md:table-cell">Mobile</TableHead>
                <TableHead className="hidden xl:table-cell">Email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Assigned to</TableHead>
                <TableHead className="hidden sm:table-cell">Created</TableHead>
                <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isPending && Array.from({ length: 5 }, (_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7} className="pl-4"><Skeleton className="h-8 w-full" /></TableCell>
                </TableRow>
              ))}
              {list.data?.map((c) => {
                const href = `/customers/${c.id}${back ? `?list=${encodeURIComponent(back.slice(1))}` : ""}`;
                return (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => router.push(href)}>
                    <TableCell className="pl-4 whitespace-nowrap">
                      <Link href={href} aria-label={`Open ${fullName(c)}`} className="font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {fullName(c)}
                      </Link>
                      <span className="ml-2 font-mono text-xs text-muted-foreground">{c.accountNumber ?? "No account yet"}</span>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground tabular-nums md:table-cell">{c.mobileNumber ?? "—"}</TableCell>
                    <TableCell className="hidden max-w-56 truncate text-muted-foreground xl:table-cell">{c.email ?? "—"}</TableCell>
                    <TableCell><CustomerStatusGlyph status={c.status} /></TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">{c.assignedTo ? fullName(c.assignedTo) : "—"}</TableCell>
                    <TableCell className="hidden whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">{date(c.createdAt, tz)}</TableCell>
                    <TableCell className="pr-3 text-right">
                      <RowActions
                        name={fullName(c)}
                        primary={canCreateJo ? { label: "New job order", onSelect: () => router.push(`/job-orders/new?customerId=${c.id}`) } : undefined}
                        menu={canEdit ? [{ label: "Edit customer", onSelect: () => setEditing(c) }] : []}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
              {list.isSuccess && list.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="whitespace-normal">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>{filtered ? "No customer matches these filters." : "No customers yet."}</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
        <CursorPager cursor={cursor} rows={list.data} />
      </div>
      {editing && <CustomerForm open onOpenChange={(open) => !open && setEditing(null)} customer={editing} />}
    </>
  );
}

function NewCustomer({ onSaved }: { onSaved: (c: Customer) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="rounded-full" onClick={() => setOpen(true)}>New customer</Button>
      <CustomerForm open={open} onOpenChange={setOpen} onSaved={onSaved} onUseExisting={onSaved} />
    </>
  );
}
