"use client";

import { CUSTOMER_STATUS_LABEL, CUSTOMER_STATUS_TONE, CUSTOMER_STATUSES, JOB_ORDER_STATUS_LABEL, JOB_ORDER_STATUS_TONE, JOB_ORDER_TYPE_LABEL } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { Mail, MapPin, Pencil, Phone, Plus, Search, X } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { initials } from "@/components/app-sidebar";
import { CursorPager, PAGE_SIZE, useCursor } from "@/components/cursor-pager";
import { CustomerForm, pillSelectClass } from "@/components/customer-form";
import { JobOrderSheet } from "@/components/job-order-sheet";
import { KycFiles } from "@/components/kyc-files";
import { NewJobOrderDialog, useCanCreateJobOrder } from "@/components/new-job-order";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsLarge } from "@/hooks/use-mobile";
import { api } from "@/lib/api";
import { date, fullName, money, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, JobOrderSummary } from "@/lib/types";

export default function CustomersPage() {
  const me = useMe();
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [status, setStatus] = useState("");
  const cursor = useCursor();
  const [selected, setSelected] = useState<Customer | null>(null);
  const [creating, setCreating] = useState(false);
  const large = useIsLarge();

  const list = useQuery({
    queryKey: ["customers", q, status, cursor.after],
    queryFn: () => api<Customer[]>("GET", `/customers${qs({ q, status, after: cursor.after, limit: PAGE_SIZE })}`),
  });
  const tz = me.tenant?.timezone;

  const detail = selected && <CustomerDetail customer={selected} onClose={() => setSelected(null)} onChanged={setSelected} />;
  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1">
        <PageHeader
          title="Customers"
          description="Prospects and subscribers: contact details, account terms, job orders and KYC documents."
          actions={
            can(me, "JOB_ORDERS", "C") && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> New customer
              </Button>
            )
          }
        />
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative min-w-60 flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                cursor.reset();
              }}
              placeholder="Search by name, account no., mobile or email"
              className="h-10 bg-background pl-9"
              aria-label="Search customers"
            />
          </div>
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              cursor.reset();
            }}
            className={pillSelectClass}
          >
            <option value="">All statuses</option>
            {CUSTOMER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CUSTOMER_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Customer</TableHead>
                <TableHead className="hidden md:table-cell">Mobile</TableHead>
                <TableHead className="hidden xl:table-cell">Email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Assigned to</TableHead>
                <TableHead className="hidden sm:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isPending &&
                Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6} className="pl-4">
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {list.data?.map((c) => (
                <TableRow
                  key={c.id}
                  data-state={selected?.id === c.id ? "selected" : undefined}
                  className="cursor-pointer"
                  onClick={() => setSelected(c)}
                >
                  <TableCell className="pl-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="size-8">
                        <AvatarFallback className="text-xs">{initials(c.firstName, c.lastName)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{fullName(c)}</div>
                        <div className="truncate text-xs text-muted-foreground">{c.accountNumber ?? "No account yet"}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{c.mobileNumber ?? "—"}</TableCell>
                  <TableCell className="hidden max-w-56 truncate xl:table-cell">{c.email ?? "—"}</TableCell>
                  <TableCell>
                    <StatusBadge tone={CUSTOMER_STATUS_TONE[c.status]}>{CUSTOMER_STATUS_LABEL[c.status]}</StatusBadge>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{c.assignedTo ? fullName(c.assignedTo) : "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell">{date(c.createdAt, tz)}</TableCell>
                </TableRow>
              ))}
              {list.data?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    {q || status ? "No customer matches these filters." : "No customers yet."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
        <CursorPager cursor={cursor} rows={list.data} />
      </div>

      {/* Detail: a side column on large screens, a sheet below (DESIGN-SYSTEM § 5.1). */}
      {large ? (
        selected && <aside className="w-96 shrink-0">{detail}</aside>
      ) : (
        <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
          <SheetContent className="w-full overflow-y-auto p-0 sm:max-w-md">
            <SheetTitle className="sr-only">Customer</SheetTitle>
            {detail}
          </SheetContent>
        </Sheet>
      )}
      <CustomerForm open={creating} onOpenChange={setCreating} onSaved={setSelected} />
    </div>
  );
}

function CustomerDetail({ customer, onClose, onChanged }: { customer: Customer; onClose: () => void; onChanged: (c: Customer) => void }) {
  const me = useMe();
  const [editing, setEditing] = useState(false);
  const [openJo, setOpenJo] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canCreate = useCanCreateJobOrder();
  const tz = me.tenant?.timezone;
  const jobOrders = useQuery({
    queryKey: ["job-orders", { customerId: customer.id }],
    queryFn: () => api<JobOrderSummary[]>("GET", `/job-orders${qs({ customerId: customer.id, limit: 20 })}`),
  });
  const address = [customer.street, customer.barangay, customer.city, customer.province].filter(Boolean).join(", ");
  const rows: [string, string][] = [
    ["Account number", customer.accountNumber ?? "—"],
    ["Order number", customer.orderNumber ?? "—"],
    ["IBAS account", customer.ibasAccountNumber ?? "—"],
    ["Credit limit", money(customer.creditLimit)],
    ["Payment terms", customer.paymentTerms ?? "—"],
    ["Tax ID / VAT", customer.taxId ?? "—"],
    ["Assigned to", customer.assignedTo ? fullName(customer.assignedTo) : "—"],
    ["Birthday", date(customer.birthday, "UTC")],
    ["Customer since", date(customer.createdAt, tz)],
  ];

  return (
    <Card className="gap-0 p-0 lg:sticky lg:top-8">
      <div className="flex items-start gap-3 p-5">
        <Avatar className="size-12">
          <AvatarFallback>{initials(customer.firstName, customer.lastName)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-semibold">{fullName(customer)}</div>
          <StatusBadge tone={CUSTOMER_STATUS_TONE[customer.status]}>{CUSTOMER_STATUS_LABEL[customer.status]}</StatusBadge>
        </div>
        {can(me, "JOB_ORDERS", "U") && (
          <Button variant="ghost" size="icon" aria-label="Edit customer" onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
        )}
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose} className="hidden lg:inline-flex">
          <X />
        </Button>
      </div>
      <div className="space-y-2 px-5 pb-4 text-sm">
        <p className="flex items-center gap-2">
          <Phone className="size-4 text-muted-foreground" aria-hidden /> {customer.mobileNumber ?? "—"}
        </p>
        <p className="flex items-center gap-2">
          <Mail className="size-4 text-muted-foreground" aria-hidden /> <span className="truncate">{customer.email ?? "—"}</span>
        </p>
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> {address || "—"}
        </p>
      </div>
      <Tabs defaultValue="overview" className="border-t px-5 pt-3 pb-5">
        <TabsList variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="job-orders">Job orders</TabsTrigger>
          {can(me, "KYC_FILES", "R") && <TabsTrigger value="kyc">KYC</TabsTrigger>}
        </TabsList>
        <TabsContent value="overview" className="pt-3">
          <dl className="space-y-2.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </TabsContent>
        <TabsContent value="job-orders" className="space-y-2 pt-3">
          {canCreate && (
            <Button variant="outline" size="sm" className="mb-2" onClick={() => setCreating(true)}>
              <Plus /> New job order
            </Button>
          )}
          {jobOrders.data?.length === 0 && <p className="text-sm text-muted-foreground">No job orders.</p>}
          {jobOrders.data?.map((jo) => (
            <button type="button" key={jo.id} onClick={() => setOpenJo(jo.id)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{jo.joNumber}</div>
                <div className="text-xs text-muted-foreground">
                  {JOB_ORDER_TYPE_LABEL[jo.type]} · {date(jo.joAt, tz)}
                </div>
              </div>
              <StatusBadge tone={JOB_ORDER_STATUS_TONE[jo.status]}>{JOB_ORDER_STATUS_LABEL[jo.status]}</StatusBadge>
            </button>
          ))}
        </TabsContent>
        <TabsContent value="kyc" className="pt-3">
          <KycFiles customerId={customer.id} />
        </TabsContent>
      </Tabs>
      <CustomerForm open={editing} onOpenChange={setEditing} customer={customer} onSaved={onChanged} />
      <JobOrderSheet id={openJo} onClose={() => setOpenJo(null)} />
      <NewJobOrderDialog open={creating} onOpenChange={setCreating} customer={customer} onCreated={setOpenJo} />
    </Card>
  );
}
