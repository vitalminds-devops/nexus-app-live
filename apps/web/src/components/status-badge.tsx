import type { Tone } from "@nexus/shared";
import { Badge } from "@/components/ui/badge";

const toneStyle: Record<Exclude<Tone, "neutral">, string> = {
  success: "bg-success-soft text-success",
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
};

export function StatusBadge({ tone, children }: { tone: Tone; children: string }) {
  if (tone === "neutral") return <Badge variant="secondary">{children}</Badge>;
  return <Badge variant="ghost" className={toneStyle[tone]}>{children}</Badge>;
}
