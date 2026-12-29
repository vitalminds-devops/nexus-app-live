"use client";

import { KYC_KINDS, LEAD_STATUS_LABEL } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CircleDot, FileText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { FactsCard } from "@/components/facts";
import { KpiStrip } from "@/components/kpi-strip";
import { useKycFiles } from "@/components/kyc-files";
import { CloseDealDialog, LeadDialog } from "@/components/lead-dialogs";
import { LeadStatusGlyph } from "@/components/lead-status";
import { StageTracker } from "@/components/stage-tracker";
import { StatusGlyph } from "@/components/status-glyph";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/api";
import { date, fullName, qs } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer, Lead, Named, Person } from "@/lib/types";

/** One lead as a page (spec: Sales, RecordDetails). `?list=` carries the Leads tab's filters and page back through the crumb. */
export default function LeadPage() {
  return (
    <Suspense>
      <LeadView />
    </Suspense>
  );
}

const TAB = "flex-none px-3 data-active:border-transparent group-data-horizontal/tabs:after:bottom-[-1px]";
const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

function LeadView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const router = useRouter();
  const me = useMe();
  const tz = me.tenant?.timezone;
  const [dialog, setDialog] = useState<"edit" | "close" | null>(null);
  const lead = useQuery({ queryKey: ["leads", id], queryFn: () => api<Lead>("GET", `/leads/${id}`) });
  const l = lead.data;
  const tenantQuery = qs({ tenantId: l?.tenantId });
  // The lead holds the customer's name and mobile only; the rest is read from the customer. Reference names are best effort.
  const customer = useQuery({ queryKey: ["customers", l?.customerId], queryFn: () => api<Customer>("GET", `/customers/${l!.customerId}`), enabled: !!l, retry: false });
  const kyc = useKycFiles(l?.customerId ?? "", !!l && can(me, "KYC_FILES", "R"));
  const isps = useQuery({ queryKey: ["isp-providers", l?.tenantId], queryFn: () => api<Named[]>("GET", `/isp-providers${tenantQuery}`), enabled: !!l?.existingIspId, retry: false });
  const externals = useQuery({ queryKey: ["external-agents", l?.tenantId], queryFn: () => api<Person[]>("GET", `/external-agents${tenantQuery}`), enabled: !!l?.externalAgentId, retry: false });
  const agents = useQuery({
    queryKey: ["people", l?.tenantId, "SALES_AGENT"],
    queryFn: () => api<Person[]>("GET", `/users/lookup${qs({ role: "SALES_AGENT", tenantId: l?.tenantId })}`),
    enabled: !!l?.agentId,
    retry: false,
  });

  // The API scopes by tenant (and the agent's own leads) and hides soft-deleted rows: a 404 or a malformed id means there is nothing to show.
  if (lead.error instanceof ApiError && (lead.error.status === 404 || lead.error.status === 400)) {
    return <AppRecovery title="Lead not found" description="This lead does not exist, or it is not in your scope. Check the address or go back to the pipeline." />;
  }
  if (lead.isError) return <AppRecovery title="Could not load the lead" description={lead.error.message} reload />;
  if (!l) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-64 w-full" /></div>;

  const jo = l.jobOrder;
  const c = customer.data;
  const name = fullName(l.customer);
  const canKyc = can(me, "KYC_FILES", "R");
  const kycDone = new Set(kyc.data?.map((f) => f.kind).filter((k) => (KYC_KINDS as readonly string[]).includes(k))).size;
  const days = daysSince(l.createdAt);
  const address = c ? [c.street, c.barangay, c.city, c.province].filter(Boolean).join(", ") : "";
  const nameOf = (people: Person[] | undefined, pid: string | null) => (pid ? (people?.find((p) => p.id === pid) ? fullName(people.find((p) => p.id === pid)!) : "—") : "—");

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Pipeline", href: `/sales${list ? `?${list}` : ""}` }, { label: name }]}
        title={name}
        status={jo ? <StatusGlyph shape="check" tone="success">Closed deal</StatusGlyph> : <LeadStatusGlyph status={l.status} />}
        meta={[`Created ${date(l.createdAt, tz)}`, l.customer.mobileNumber ?? "No mobile number"]}
        actions={
          <>
            {!jo && can(me, "SALES", "C") && <Button className="rounded-full" onClick={() => setDialog("close")}>Close deal</Button>}
            {jo && can(me, "JOB_ORDERS", "R") && <Button asChild className="rounded-full"><Link href={`/job-orders/${jo.id}`}>View job order</Link></Button>}
            {!jo && can(me, "SALES", "U") && <Button variant="outline" className="rounded-full" onClick={() => setDialog("edit")}>Edit lead</Button>}
          </>
        }
      />

      <KpiStrip
        items={[
          { icon: CircleDot, label: "Lead status", value: jo ? "Closed deal" : LEAD_STATUS_LABEL[l.status], note: jo ? "Follow it through its job order" : "Open lead" },
          { icon: FileText, label: "Plan", value: jo?.plan ? `${jo.plan.family} · ${jo.plan.name}` : "—", note: "Chosen at close deal" },
          { icon: ShieldCheck, label: "KYC files", value: canKyc && kyc.data ? kycDone : "—", unit: canKyc && kyc.data ? `of ${KYC_KINDS.length} kinds` : undefined, note: canKyc ? (kyc.data ? "On the customer" : "Loading") : "Not in your scope" },
          { icon: CalendarDays, label: "Created", value: date(l.createdAt, tz), note: days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"} ago` },
        ]}
      />

      <Card className="p-0">
        <Tabs defaultValue="overview" className="gap-0">
          <TabsList variant="line" aria-label="Lead sections" className="group-data-horizontal/tabs:h-11 w-full justify-start gap-0 overflow-x-auto overflow-y-hidden border-b px-4 py-0 [scrollbar-width:none]">
            <TabsTrigger value="overview" className={TAB}>Overview</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="grid gap-4 p-6 md:grid-cols-2">
            <FactsCard
              title="Lead"
              rows={[
                ["Status", jo ? "Closed deal" : LEAD_STATUS_LABEL[l.status]],
                ["Plan", jo?.plan ? `${jo.plan.family} · ${jo.plan.name}` : "—"],
                ["Current ISP", isps.data?.find((i) => i.id === l.existingIspId)?.name ?? "—"],
                ["External agent", nameOf(externals.data, l.externalAgentId)],
                ["Agent", nameOf(agents.data, l.agentId)],
                ["Remarks", l.remarks ?? "—"],
              ]}
            />
            <FactsCard
              title="Customer"
              rows={[
                ["Name", name],
                ["Mobile", l.customer.mobileNumber ?? "—"],
                ["Email", c?.email ?? "—"],
                ["Address", address || "—"],
              ]}
            >
              <Link href={`/customers/${l.customerId}`} className="w-fit text-sm font-medium underline underline-offset-4">Open customer page</Link>
            </FactsCard>
            {jo ? (
              <FactsCard title="Job order" rows={[["Job order", <span key="n" className="font-mono">{jo.joNumber}</span>], ["Status", <StageTracker key="s" status={jo.status} />]]}>
                {can(me, "JOB_ORDERS", "R") && <Link href={`/job-orders/${jo.id}`} className="w-fit text-sm font-medium underline underline-offset-4">Open job order</Link>}
              </FactsCard>
            ) : (
              <Card className="gap-3.5 p-5 md:col-span-2">
                <h2 className="text-[15px] font-semibold">Close deal readiness</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Closing opens an activation job order in For verification. Missing KYC for the plan blocks it, and the dialog shows what is missing.
                </p>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </Card>
      {dialog === "edit" && <LeadDialog lead={l} onClose={() => setDialog(null)} />}
      {dialog === "close" && <CloseDealDialog lead={l} onClose={() => setDialog(null)} onClosed={(joId) => router.push(`/job-orders/${joId}`)} />}
    </>
  );
}
