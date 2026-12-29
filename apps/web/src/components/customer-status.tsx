import type { CustomerStatus } from "@nexus/shared";
import { CUSTOMER_STATUS_LABEL } from "@nexus/shared";
import { StatusGlyph } from "@/components/status-glyph";

const GLYPH = {
  PROSPECT: ["dashed", "neutral"],
  ACTIVE: ["check", "success"],
  ADS: ["triangle", "warning"],
  PDS: ["triangle", "warning"],
  TERMINATED: ["x", "danger"],
} as const satisfies Record<CustomerStatus, readonly [Parameters<typeof StatusGlyph>[0]["shape"], Parameters<typeof StatusGlyph>[0]["tone"]]>;

/** A customer status as its own shape plus its name (spec rule 6). */
export function CustomerStatusGlyph({ status }: { status: CustomerStatus }) {
  return <StatusGlyph shape={GLYPH[status][0]} tone={GLYPH[status][1]}>{CUSTOMER_STATUS_LABEL[status]}</StatusGlyph>;
}
