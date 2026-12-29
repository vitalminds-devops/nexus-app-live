import {
  canManageJobOrderHold,
  HOLD_REASON_LABEL,
  HOLD_REASON_STATUSES,
  HOLD_REASONS,
  JOB_ORDER_STATUS_LABEL,
  type HoldReason,
  type JobOrderStatus,
} from "@nexus/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/session";
import type { AllowedTransition } from "@/lib/types";

type Kind = "forward" | "return" | "field" | "destructive";
export interface MoveAction {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

/** The verb for a move and how it ranks (forward, then return, then field outcomes). The server still decides what is allowed. */
export function describeMove(from: JobOrderStatus, to: JobOrderStatus): { label: string; kind: Kind } {
  switch (to) {
    case "DISPATCHED": return { label: "Dispatch", kind: "forward" };
    case "FOC_INSTALLED": return { label: "Mark installed", kind: "forward" };
    case "ACTIVATED": return { label: "Activate", kind: "forward" };
    case "RESOLVED": return { label: "Resolve", kind: "forward" };
    case "PENDING": case "OVERSPAN": case "RESCHEDULED": case "FULL_NAP": return { label: `Mark ${JOB_ORDER_STATUS_LABEL[to].toLowerCase()}`, kind: "field" };
    case "CANCELLED": return { label: "Cancel", kind: "destructive" };
    case "BLACKLISTED": return { label: "Blacklist", kind: "destructive" };
    case "FOR_DISPATCH": return from === "FOR_CONFIRMATION" ? { label: "Confirm", kind: "forward" } : { label: "Back to dispatch", kind: "return" };
    case "FOR_CONFIRMATION": return from === "FOR_VALIDATION" ? { label: "Validate", kind: "forward" } : { label: "Return to confirmation", kind: "return" };
    case "FOR_VALIDATION":
      return from === "FOR_VERIFICATION" ? { label: "Verify", kind: "forward" } : from === "CANCELLED" ? { label: "Reopen", kind: "return" } : { label: "Return to validation", kind: "return" };
    default: return { label: "Return to verification", kind: "return" };
  }
}

const rank: Record<Kind, number> = { forward: 0, return: 1, field: 2, destructive: 3 };

/**
 * The primary move, a secondary one, and the rest for a job order's menu (spec rule 5): moves come from the server's
 * allowed list, holds from the shared hold rules. Cancel and Blacklist are red and last.
 */
export function useJobOrderActions(jo: { id: string; status: JobOrderStatus; holdReason: HoldReason | null }, moves: AllowedTransition[] | undefined, onMove: (t: AllowedTransition) => void) {
  const { role } = useMe();
  const qc = useQueryClient();
  const hold = useMutation({
    mutationFn: (holdReason: HoldReason | null) => api("POST", `/job-orders/${jo.id}/hold`, { holdReason }),
    onSuccess: (_, reason) => {
      toast.success(reason ? `On hold: ${HOLD_REASON_LABEL[reason]}` : "Hold released");
      void qc.invalidateQueries({ queryKey: ["job-orders"] });
      void qc.invalidateQueries({ queryKey: ["job-order", jo.id] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Could not change the hold"),
  });
  const ranked = (moves ?? [])
    .map((t) => ({ t, ...describeMove(jo.status, t.to) }))
    .sort((a, b) => rank[a.kind] - rank[b.kind])
    .map<MoveAction & { kind: Kind }>(({ t, label, kind }) => ({ label, kind, destructive: kind === "destructive", onSelect: () => onMove(t) }));
  const [primary, ...rest] = ranked.filter((m) => m.kind !== "destructive");
  const secondary = rest.find((m) => m.kind === "return") ?? rest[0];
  const others = [...rest.filter((m) => m !== secondary), ...ranked.filter((m) => m.kind === "destructive")];

  const holds: MoveAction[] = jo.holdReason
    ? canManageJobOrderHold(role, jo.holdReason) ? [{ label: `On hold: ${HOLD_REASON_LABEL[jo.holdReason]} (release)`, onSelect: () => hold.mutate(null) }] : []
    : HOLD_REASONS.filter((r) => HOLD_REASON_STATUSES[r].includes(jo.status) && canManageJobOrderHold(role, r)).map((r) => ({ label: `Put on hold: ${HOLD_REASON_LABEL[r]}`, onSelect: () => hold.mutate(r) }));
  // Holds sit before the red items so destructive moves stay last.
  const menu = [...others.filter((m) => !m.destructive), ...holds, ...others.filter((m) => m.destructive)];
  return { primary, secondary, menu, holding: hold.isPending };
}
