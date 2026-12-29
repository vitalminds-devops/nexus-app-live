"use client";

import { SERIAL_STATUS_LABEL } from "@nexus/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, MapPin, MoreHorizontal, Package, UserRound } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip } from "@/components/kpi-strip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { SerialStatusGlyph, useSerialActions } from "@/components/warehouse/serial-parts";
import { api } from "@/lib/api";
import { fullName } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { Customer } from "@/lib/types";
import { useRefs, useSerial } from "@/lib/warehouse";

/** One serialized unit as a page (spec: SerialDetail). `?list=` carries the list's filters for the breadcrumb. */
export default function SerialPage() {
  return (
    <Suspense>
      <SerialView />
    </Suspense>
  );
}

function SerialView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const me = useMe();
  const refs = useRefs();
  const actions = useSerialActions();
  const { serial: s, isError, error, invalid } = useSerial(id);
  const customerId = s?.customerId;
  // The name is a courtesy: roles without job-order access just see "Installed".
  const customer = useQuery({ queryKey: ["customer", customerId], queryFn: () => api<Customer>("GET", `/customers/${customerId}`), enabled: !!customerId && can(me, "JOB_ORDERS", "R") });

  if (invalid || s === null) return <AppRecovery title="Serial not found" description="This serial does not exist, or it is not in your scope. Check the address or go back to the list." />;
  if (isError) return <AppRecovery title="Could not load the serial" description={error.message} reload />;
  if (s === undefined || refs.isPending) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-48 w-full" /></div>;

  const material = refs.materials.get(s.materialId);
  const location = s.locationId ? (refs.locations.get(s.locationId)?.name ?? "—") : "Installed";
  const customerName = customer.data ? fullName(customer.data) : undefined;
  const canFix = can(me, "WAREHOUSE", "U");
  const menu = actions.menu(s);
  const facts: [string, React.ReactNode][] = [
    ["Serial no.", <span key="n" className="font-mono">{s.serialNo}</span>],
    ["MAC address", s.macAddress ? <span key="m" className="font-mono">{s.macAddress}</span> : "—"],
    ["Material", material?.code ?? "—"],
    ["Status", SERIAL_STATUS_LABEL[s.status]],
    ["Location", location],
    ...(s.customerId ? ([["Customer", customerName ? <Link key="c" href={`/customers/${s.customerId}`} className="underline underline-offset-4">{customerName}</Link> : "Installed at a customer"]] as [string, React.ReactNode][]) : []),
  ];

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Serials & reels", href: `/warehouse/serials${list ? `?${list}` : ""}` }, { label: s.serialNo }]}
        title={s.serialNo}
        mono
        status={<SerialStatusGlyph status={s.status} />}
        meta={[material?.code ?? "—", `MAC ${s.macAddress ?? "—"}`]}
        actions={
          canFix && (
            <>
              <Button variant="outline" className="rounded-full" onClick={() => actions.fix(s)}>Fix serial or MAC</Button>
              {menu.length > 0 && (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" className="rounded-full" aria-label={`More actions for ${s.serialNo}`}><MoreHorizontal /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {menu.map((i) => (
                      <DropdownMenuItem key={i.label} variant={"destructive" in i && i.destructive ? "destructive" : "default"} onSelect={i.onSelect}>{i.label}</DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </>
          )
        }
      />
      <KpiStrip
        items={[
          { icon: Check, label: "Status", value: SERIAL_STATUS_LABEL[s.status], note: "Current state" },
          { icon: MapPin, label: "Location", value: location, note: "Where it is now" },
          { icon: Package, label: "Material", value: material?.code ?? "—", note: material?.description ?? "" },
          { icon: UserRound, label: "Customer", value: customerName ?? (s.customerId ? "Installed" : "None"), note: "Only when installed" },
        ]}
      />
      <Card className="max-w-2xl p-5">
        <h2 className="mb-3.5 text-[15px] font-semibold">Unit</h2>
        <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-3 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {actions.dialogs}
    </>
  );
}
