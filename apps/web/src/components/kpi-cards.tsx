import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export interface Kpi {
  label: string;
  note: string;
  icon: LucideIcon;
  value: number;
}

/** One bordered strip of figures above a list (design direction 1). `kpis` undefined shows a skeleton. */
export function KpiCards({ kpis }: { kpis?: Kpi[] }) {
  if (!kpis) return <Skeleton className="mb-4 h-[104px] rounded-xl" />;
  return (
    <Card className="mb-4 grid grid-cols-2 gap-px overflow-hidden bg-border py-0 lg:grid-cols-4">
      {kpis.map((k) => (
        <div key={k.label} className="bg-card p-5">
          <div className="flex items-center gap-2 text-muted-foreground">
            <k.icon className="size-[18px]" aria-hidden />
            <span className="text-xs font-medium uppercase tracking-wider">{k.label}</span>
          </div>
          <div className="mt-2 font-mono text-3xl font-medium tabular-nums">{k.value.toLocaleString("en-US")}</div>
          <p className="mt-1.5 text-xs text-muted-foreground">{k.note}</p>
        </div>
      ))}
    </Card>
  );
}
