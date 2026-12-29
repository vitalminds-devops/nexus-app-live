import { JOB_ORDER_STATUS_LABEL, type JobOrderStatus } from "@nexus/shared";
import { cn } from "cn";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export const STAGES = ["Verify", "Confirm", "Dispatch", "Field", "Live"] as const;

/** Where a status sits on the lifecycle: 1..5, or 0 when the job order stopped (cancelled, blacklisted). */
export const JOB_ORDER_STAGE: Record<JobOrderStatus, number> = {
  FOR_VERIFICATION: 1,
  FOR_VALIDATION: 1,
  FOR_CONFIRMATION: 2,
  FOR_DISPATCH: 3,
  DISPATCHED: 4,
  PENDING: 4,
  RESCHEDULED: 4,
  OVERSPAN: 4,
  FULL_NAP: 4,
  FOC_INSTALLED: 4,
  ACTIVATED: 5,
  RESOLVED: 5,
  CANCELLED: 0,
  BLACKLISTED: 0,
};

const stageText = (n: number) => (n === 0 ? "Stopped" : `Stage ${n} of ${STAGES.length}, ${STAGES[n - 1]}`);

const seg = (n: number, i: number) => cn("h-1 rounded-full", i < n ? (n === STAGES.length ? "bg-success" : "bg-primary") : "bg-border");

/** Five segments plus the status name; the segments say how far along, not how healthy (DESIGN-SYSTEM § status). */
export function StageTracker({ status }: { status: JobOrderStatus }) {
  const n = JOB_ORDER_STAGE[status];
  return (
    <div className="flex items-center gap-2.5 whitespace-nowrap">
      <Tooltip>
        <TooltipTrigger asChild>
          <span role="img" aria-label={stageText(n)} className="flex gap-[3px]">
            {STAGES.map((s, i) => (
              <span key={s} className={cn(seg(n, i), "w-[18px]")} />
            ))}
          </span>
        </TooltipTrigger>
        <TooltipContent>{stageText(n)}</TooltipContent>
      </Tooltip>
      <span className={cn("font-medium", n === 0 && "text-muted-foreground")}>{JOB_ORDER_STATUS_LABEL[status]}</span>
    </div>
  );
}

/** The labelled version for a detail panel. */
export function StageSteps({ status }: { status: JobOrderStatus }) {
  const n = JOB_ORDER_STAGE[status];
  return (
    <ol aria-label={stageText(n)} className="grid grid-cols-5 gap-1">
      {STAGES.map((s, i) => (
        <li key={s}>
          <div className={cn(seg(n, i), "mb-1.5")} />
          <div className={cn("text-xs", i < n ? "text-foreground" : "text-muted-foreground", i === n - 1 && "font-semibold")}>{s}</div>
        </li>
      ))}
    </ol>
  );
}
