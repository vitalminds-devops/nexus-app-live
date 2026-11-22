import type { Tone } from "@nexus/shared";

const TONE: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
  neutral: "bg-muted text-gray-700",
};

/** Soft background, strong text, always a label (DESIGN-SYSTEM § 2.3, § 7: status is never colour alone). */
export function StatusBadge({ tone, children }: { tone: Tone; children: string }) {
  return <span className={`inline-flex h-6 items-center rounded-md px-2 text-xs font-medium whitespace-nowrap ${TONE[tone]}`}>{children}</span>;
}
