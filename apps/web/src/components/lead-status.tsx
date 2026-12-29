import { LEAD_STATUS_LABEL, type LeadStatus } from "@nexus/shared";
import { StatusGlyph } from "@/components/status-glyph";

const GLYPH = {
  LEAD: ["circle", "neutral"],
  OPPORTUNITY: ["dot", "info"],
  FINANCIAL_CONCERN: ["triangle", "warning"],
  NOT_INTERESTED: ["x", "danger"],
  CONNECTED_WITH_OTHER_ISP: ["arrow", "neutral"],
  OTHERS: ["more", "neutral"],
} as const satisfies Record<LeadStatus, readonly [Parameters<typeof StatusGlyph>[0]["shape"], Parameters<typeof StatusGlyph>[0]["tone"]]>;

/** A lead status as its own shape plus its name (spec rule 6). */
export function LeadStatusGlyph({ status }: { status: LeadStatus }) {
  return <StatusGlyph shape={GLYPH[status][0]} tone={GLYPH[status][1]}>{LEAD_STATUS_LABEL[status]}</StatusGlyph>;
}
