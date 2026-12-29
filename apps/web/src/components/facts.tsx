import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

/** A titled card of label/value pairs for the Overview tab of a record page (RecordDetails design). `children` follows the list. */
export function FactsCard({ title, rows, children }: { title: string; rows?: [string, ReactNode][]; children?: ReactNode }) {
  return (
    <Card className="min-w-0 gap-3.5 p-5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {rows && (
        <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="wrap-anywhere">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </Card>
  );
}
