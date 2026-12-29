import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "cn";

interface Item {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

/**
 * A row's one primary action as an outlined pill, then a `⋯` menu with the rest (spec rule 5). Nothing renders when there is neither a primary nor a menu;
 * an empty menu hides `⋯`, and a menu without a primary still shows it. Clicks stay inside (keys are not stopped: that would swallow the menu's Escape), so they never open the row. Destructive items sort last.
 */
export function RowActions({ primary, menu = [], name }: { primary?: Item & { disabled?: boolean }; menu?: Item[]; name: string }) {
  const items = [...menu].sort((a, b) => Number(!!a.destructive) - Number(!!b.destructive));
  if (!primary && items.length === 0) return null;
  return (
    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      {primary && (
        <Button
          type="button"
          variant="outline"
          className={cn("rounded-full aria-disabled:cursor-not-allowed aria-disabled:bg-muted aria-disabled:text-muted-foreground", primary.destructive && "text-destructive")}
          aria-label={`${primary.label} ${name}`}
          aria-disabled={primary.disabled || undefined}
          onClick={() => !primary.disabled && primary.onSelect()}
        >
          {primary.label}
        </Button>
      )}
      {primary && items.length === 0 && <span aria-hidden className="size-8 shrink-0" />}
      {items.length > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={`Actions for ${name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {items.map((i) => (
              <DropdownMenuItem key={i.label} variant={i.destructive ? "destructive" : "default"} onSelect={i.onSelect}>
                {i.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
