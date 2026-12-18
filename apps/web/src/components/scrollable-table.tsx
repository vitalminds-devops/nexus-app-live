"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Table } from "@/components/ui/table";

type ScrollableTableProps = Omit<ComponentProps<typeof Table>, "ref"> & { label: string };

/** Let keyboard users scroll a wide table without adding a tab stop when it fits. */
export function ScrollableTable({ label, ...props }: ScrollableTableProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const region = regionRef.current;
    const table = tableRef.current;
    if (!region || !table) return;

    const checkOverflow = () => setOverflows(region.scrollWidth > region.clientWidth);
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(region);
    observer.observe(table);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={regionRef}
      role={overflows ? "region" : undefined}
      aria-label={overflows ? label : undefined}
      tabIndex={overflows ? 0 : undefined}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground [&>[data-slot=table-container]]:overflow-visible"
    >
      <Table {...props} ref={tableRef} />
    </div>
  );
}
