import { CirclePlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** A dashed filter pill that opens a check list (one value at a time) and shows the chosen value (shadcn data-table "faceted filter"). */
export function FacetFilter<T extends string>({ label, value, onChange, options }: { label: string; value: T | undefined; onChange: (value: T | undefined) => void; options: readonly { value: T; label: string }[] }) {
  const chosen = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9 rounded-full border-dashed px-3" aria-label={chosen ? `${label}: ${chosen.label}` : label}>
          <CirclePlus aria-hidden /> {label}
          {chosen && (
            <>
              <span className="h-4 w-px bg-border" aria-hidden />
              <Badge variant="secondary" className="rounded-md font-medium">{chosen.label}</Badge>
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {options.map((o) => (
          <DropdownMenuCheckboxItem key={o.value} checked={o.value === value} onCheckedChange={(on) => onChange(on ? o.value : undefined)}>
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
        {chosen && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange(undefined)}>Clear filter</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
