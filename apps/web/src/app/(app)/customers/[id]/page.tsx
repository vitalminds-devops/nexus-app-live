"use client";

import { JOB_ORDER_STATUS_LABEL, JOB_ORDER_TYPE_LABEL, KYC_KINDS } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ClipboardList, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { CustomerForm } from "@/components/customer-form";
import { CustomerStatusGlyph } from "@/components/customer-status";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip } from "@/components/kpi-strip";
import { KycFiles, useKycFiles } from "@/components/kyc-files";
import { useCanCreateJobOrder } from "@/components/new-job-order";
import { JOB_ORDER_STAGE, StageTracker } from "@/components/stage-tracker";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/api";
import { date, dateTime, fullName, money, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, JobOrderSummary } from "@/lib/types";

/** One customer as a page (spec: Customers, CustomerDetail). `?list=` carries the list's search and status back through the crumb. */
export default function CustomerPage() {
  return (
    <Suspense>
      <CustomerView />
    </Suspense>
  );
}

const TAB = "flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";

function CustomerView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const router = useRouter();
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [editing, setEditing] = useState(false);
  const canCreateJo = useCanCreateJobOrder();
  const canKyc = can(me, "KYC_FILES", "R");
  const customer = useQuery({ queryKey: ["customers", id], queryFn: () => api<Customer>("GET", `/customers/${id}`) });
  const jobOrders = useQuery({
    queryKey: ["job-orders", { customerId: id }],
    queryFn: () => api<JobOrderSummary[]>("GET", `/job-orders${qs({ customerId: id, limit: 100 })}`),
    enabled: customer.isSuccess,
  });
  const kyc = useKycFiles(id, customer.isSuccess && canKyc);

  // The API scopes by tenant and hides soft-deleted rows: a 404 (or a malformed id) means there is nothing to show.
  if (customer.error instanceof ApiError && (customer.error.status === 404 || customer.error.status === 400)) {
    return <AppRecovery title="Customer not found" description="This customer does not exist, or it is not in your scope. Check the address or go back to the list." />;
  }
  if (customer.isError) return <AppRecovery title="Could not load the customer" description={customer.error.message} reload />;
  const c = customer.data;
  if (!c) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;

  const jos = jobOrders.data;
  const closed = jos?.filter((j) => [0, 5].includes(JOB_ORDER_STAGE[j.status])).length ?? 0;
  const latest = jos?.find((j) => ![0, 5].includes(JOB_ORDER_STAGE[j.status]));
  const kycDone = new Set(kyc.data?.map((f) => f.kind).filter((k) => (KYC_KINDS as readonly string[]).includes(k))).size;
  const days = daysSince(c.createdAt);
  const address = [c.street, c.barangay, c.city, c.province].filter(Boolean).join(", ");

  const contact: [string, string][] = [
    ["Mobile", c.mobileNumber ?? "—"],
    ["Email", c.email ?? "—"],
    ["Address", address || "—"],
    ["Birthday", date(c.birthday, "UTC")],
  ];
  const account: [string, string][] = [
    ["Account number", c.accountNumber ?? "—"],
    ["Order number", c.orderNumber ?? "—"],
    ["IBAS account", c.ibasAccountNumber ?? "—"],
    ["Credit limit", money(c.creditLimit)],
    ["Payment terms", c.paymentTerms ?? "—"],
    ["Tax ID / VAT", c.taxId ?? "—"],
    ["Assigned to", c.assignedTo ? fullName(c.assignedTo) : "—"],
  ];

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Customers", href: `/customers${list ? `?${list}` : ""}` }, { label: fullName(c) }]}
        title={fullName(c)}
        status={<CustomerStatusGlyph status={c.status} />}
        meta={[c.accountNumber ?? "No account yet", c.assignedTo ? `Assigned to ${fullName(c.assignedTo)}` : "Not assigned", `Created ${date(c.createdAt, tz)}`]}
        actions={
          <>
            {canCreateJo && (
              <Button asChild className="rounded-full">
                <Link href={`/job-orders/new?customerId=${c.id}`}>New job order</Link>
              </Button>
            )}
            {can(me, "JOB_ORDERS", "U") && <Button variant="outline" className="rounded-full" onClick={() => setEditing(true)}>Edit</Button>}
          </>
        }
      />

      <KpiStrip
        items={[
          { icon: ClipboardList, label: "Job orders", value: jos?.length ?? "—", note: jos ? `${jos.length - closed} open, ${closed} closed` : "Loading" },
          { icon: Truck, label: "In progress", value: jos ? jos.length - closed : "—", note: latest ? JOB_ORDER_STATUS_LABEL[latest.status] : "Nothing open" },
          { icon: ShieldCheck, label: "KYC files", value: canKyc && kyc.data ? kycDone : "—", unit: canKyc && kyc.data ? `of ${KYC_KINDS.length} kinds` : undefined, note: canKyc ? (kyc.data ? (kycDone < KYC_KINDS.length ? "Some kinds missing" : "Complete") : "Loading") : "Not in your scope" },
          { icon: CalendarDays, label: "Customer since", value: days, unit: days === 1 ? "day" : "days", note: date(c.createdAt, tz) },
        ]}
      />

      <Card className="p-0">
        <Tabs defaultValue="overview" className="gap-0">
          <TabsList variant="line" aria-label="Customer sections" className="group-data-horizontal/tabs:h-11 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-4 py-0 [scrollbar-width:none]">
            <TabsTrigger value="overview" className={TAB}>Overview</TabsTrigger>
            <TabsTrigger value="job-orders" className={TAB}>Job orders</TabsTrigger>
            {canKyc && <TabsTrigger value="kyc" className={TAB}>KYC</TabsTrigger>}
          </TabsList>
          <TabsContent value="overview" className="grid gap-8 p-6 md:grid-cols-2">
            <Facts title="Contact and address" rows={contact} />
            <Facts title="Account" rows={account} />
          </TabsContent>
          <TabsContent value="job-orders" className="p-0">
            {jobOrders.isError ? (
              <Alert variant="destructive" className="m-4 w-auto">
                <AlertTitle>Could not load job orders</AlertTitle>
                <AlertDescription>
                  <p>{jobOrders.error.message}</p>
                  <Button type="button" variant="outline" size="sm" onClick={(event) => {
                    // Retry disappears with the error; keep focus on the tab panel.
                    event.currentTarget.closest<HTMLElement>("[role=tabpanel]")?.focus();
                    void jobOrders.refetch();
                  }}>Retry</Button>
                </AlertDescription>
              </Alert>
            ) : (
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="h-10 pl-4">Job order</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!jos && <TableRow><TableCell colSpan={4} className="pl-4"><Skeleton className="h-8 w-full" /></TableCell></TableRow>}
                  {jos?.length === 0 && <TableRow><TableCell colSpan={4} className="pl-4 text-muted-foreground">No job orders.</TableCell></TableRow>}
                  {jos?.map((jo) => {
                    const href = `/job-orders/${jo.id}?from=customer:${c.id}`;
                    return (
                      <TableRow key={jo.id} className="cursor-pointer" onClick={() => router.push(href)}>
                        <TableCell className="pl-4">
                          <Link href={href} className="font-mono text-[13px] font-medium underline-offset-4 hover:underline" onClick={(e) => e.stopPropagation()}>{jo.joNumber}</Link>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{JOB_ORDER_TYPE_LABEL[jo.type]}</TableCell>
                        <TableCell><StageTracker status={jo.status} /></TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">{dateTime(jo.joAt, tz)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </TabsContent>
          {canKyc && <TabsContent value="kyc" className="p-6"><KycFiles customerId={c.id} /></TabsContent>}
        </Tabs>
      </Card>
      <CustomerForm open={editing} onOpenChange={setEditing} customer={c} />
    </>
  );
}

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

function Facts({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section>
      <h2 className="mb-3 text-[15px] font-semibold">{title}</h2>
      <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="wrap-anywhere">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
