"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export const PAGE_SIZE = 25;

/**
 * Keyset paging (WEB-UI § 5): the API returns pages without totals, so the UI keeps the cursors it has seen
 * and offers Previous / Next. `reset()` goes back to the first page when filters change.
 */
export function useCursor(initial: string[] = []) {
  const [stack, setStack] = useState<string[]>(initial);
  return {
    stack,
    after: stack.at(-1),
    page: stack.length + 1,
    next: (lastId: string) => setStack((s) => [...s, lastId]),
    previous: () => setStack((s) => s.slice(0, -1)),
    reset: () => setStack([]),
  };
}

export function CursorPager({ cursor, rows }: { cursor: ReturnType<typeof useCursor>; rows: { id: string }[] | undefined }) {
  const hasNext = (rows?.length ?? 0) === PAGE_SIZE;
  if (cursor.page === 1 && !hasNext) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-4 text-sm text-muted-foreground">
      <span aria-live="polite">Page {cursor.page}</span>
      <div className="flex overflow-hidden rounded-full border">
        <Button type="button" variant="ghost" size="icon-lg" className="rounded-none" aria-label="Previous page" disabled={cursor.page === 1} onClick={cursor.previous}>
          <ChevronLeft />
        </Button>
        <Button type="button" variant="ghost" size="icon-lg" className="rounded-none border-l" aria-label="Next page" disabled={!hasNext} onClick={() => rows && cursor.next(rows[rows.length - 1].id)}>
          <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
