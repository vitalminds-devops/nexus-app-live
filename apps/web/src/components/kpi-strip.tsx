import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export interface KpiItem {
  icon: LucideIcon;
  label: string;
  value: string | number;
  unit?: string;
  note: string;
}

/** One card, cells split by hairlines (spec rule 2). `loading` shows a skeleton of the same height. */
export function KpiStrip({ items, loading }: { items: KpiItem[]; loading?: boolean }) {
  if (loading) return <Skeleton className="mb-4 h-[104px] rounded-xl" />;
  return (
    <Card data-kpi-strip className="mb-4 grid grid-cols-2 gap-px overflow-hidden bg-border py-0 lg:grid-cols-4">
      {items.map((k) => (
        <div key={k.label} className="bg-card p-5">
          <div className="flex items-center gap-2 text-muted-foreground">
            <k.icon className="size-[18px]" aria-hidden />
            <span className="text-xs font-medium uppercase tracking-wider">{k.label}</span>
          </div>
          <div className="mt-2 font-mono text-3xl font-medium tabular-nums">
            {typeof k.value === "number" ? k.value.toLocaleString("en-US") : k.value}
            {k.unit && <span className="ml-1.5 text-sm font-normal text-muted-foreground">{k.unit}</span>}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{k.note}</p>
        </div>
      ))}
    </Card>
  );
}
