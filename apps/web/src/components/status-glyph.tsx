import { ArrowRight, Check, Circle, CircleDashed, CircleDot, Ellipsis, Minus, TriangleAlert, Undo2, X, type LucideIcon } from "lucide-react";
import { cn } from "cn";

const shapes = { check: Check, triangle: TriangleAlert, return: Undo2, dash: Minus, x: X, circle: Circle, dashed: CircleDashed, dot: CircleDot, arrow: ArrowRight, more: Ellipsis } satisfies Record<string, LucideIcon>;
const tones = { info: "text-info", success: "text-success", warning: "text-warning", danger: "text-destructive", neutral: "text-muted-foreground" };

/** A status is its own shape plus its name, never colour alone (spec rule 6). */
export function StatusGlyph({ shape, tone, children }: { shape: keyof typeof shapes; tone: keyof typeof tones; children: string }) {
  const Icon = shapes[shape];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", tones[tone])}>
      <Icon className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}
