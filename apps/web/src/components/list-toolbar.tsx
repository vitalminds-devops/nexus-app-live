import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";

/** Search box (when the list is searchable), then the dashed facet pills (spec rule 3). */
export function ListToolbar({ search, facets }: { search?: { value: string; onChange: (v: string) => void; placeholder: string }; facets: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {search && (
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={search.value} onChange={(e) => search.onChange(e.target.value)} placeholder={search.placeholder} aria-label={search.placeholder} className="h-9 rounded-full pl-9" />
        </div>
      )}
      {facets}
    </div>
  );
}
