"use client";

import { Gauge, MapPin, Package, Ruler } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppRecovery } from "@/components/app-recovery";
import { DetailHeader } from "@/components/detail-header";
import { KpiStrip } from "@/components/kpi-strip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ReelBar, reelPercent, ReelStatusGlyph, useSerialActions } from "@/components/warehouse/serial-parts";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import { useRefs, useWarehouseQuery, type Reel } from "@/lib/warehouse";

/** One cable reel as a page (spec: SerialDetail, reel variant). */
export default function ReelPage() {
  return (
    <Suspense>
      <ReelView />
    </Suspense>
  );
}

function ReelView() {
  const { id } = useParams<{ id: string }>();
  const list = useSearchParams().get("list");
  const me = useMe();
  const refs = useRefs();
  const actions = useSerialActions();
  // The reel list is unpaged and tenant-scoped, so the reel is found in it; an id it lacks has no page.
  const reels = useWarehouseQuery<Reel[]>("/reels");
  if (reels.isError) return <AppRecovery title="Could not load the reel" description={reels.error.message} reload />;
  if (reels.isPending || refs.isPending) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-48 w-full" /></div>;
  const r = reels.data.find((x) => x.id === id.toLowerCase());
  if (!r) return <AppRecovery title="Reel not found" description="This reel does not exist, or it is not in your scope. Check the address or go back to the list." />;

  const material = refs.materials.get(r.materialId);
  const location = refs.locations.get(r.locationId)?.name ?? "—";
  const m = (n: number) => `${n.toLocaleString("en-US")} m`;
  const facts: [string, string][] = [["Reel no.", r.reelNo], ["Material", material?.code ?? "—"], ["Location", location], ["Remaining", m(r.remainingMeters)], ["Total", m(r.totalMeters)]];

  return (
    <>
      <DetailHeader
        crumbs={[{ label: "Warehouse", href: "/warehouse" }, { label: "Serials & reels", href: `/warehouse/serials?${list ?? "tab=reels"}` }, { label: r.reelNo }]}
        title={r.reelNo}
        mono
        status={<ReelStatusGlyph reel={r} />}
        meta={[material?.code ?? "—", location]}
        actions={can(me, "WAREHOUSE", "U") && <Button variant="outline" className="rounded-full" onClick={() => actions.setRemaining(r)}>Set remaining</Button>}
      />
      <KpiStrip
        items={[
          { icon: Ruler, label: "Remaining", value: r.remainingMeters, unit: "m", note: `of ${m(r.totalMeters)}` },
          { icon: Gauge, label: "Left", value: reelPercent(r), unit: "%", note: "Of the full reel" },
          { icon: MapPin, label: "Location", value: location, note: "Where it is now" },
          { icon: Package, label: "Material", value: material?.code ?? "—", note: material?.description ?? "" },
        ]}
      />
      <Card className="max-w-2xl p-5">
        <h2 className="mb-3.5 text-[15px] font-semibold">Reel</h2>
        <div className="mb-4">
          <div className="mb-2 flex justify-between text-sm">
            <span className="font-medium">{m(r.remainingMeters)} of {m(r.totalMeters)}</span>
            <span className="text-muted-foreground">{reelPercent(r)}% left</span>
          </div>
          <ReelBar reel={r} />
        </div>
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
