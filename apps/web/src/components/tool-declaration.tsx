"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, downloadFile } from "@/lib/api";
import type { ToolDeclaration } from "@/lib/types";

/** Shared by the technician's Tools page and the staff list (Warehouse → Tool declarations). */
export const DECLARATIONS_KEY = ["tool-declarations"];
export const COUNTS = ["good", "defective", "missing", "returned"] as const;
export type Count = (typeof COUNTS)[number];
export const COUNT_LABEL: Record<Count, string> = { good: "Good", defective: "Defective", missing: "Missing", returned: "Returned" };

export function DeclarationItems({ declaration: d }: { declaration: ToolDeclaration }) {
  return (
    <ul className="divide-y text-sm">
      {d.items.map((i) => (
        <li key={i.toolId} className="py-2">
          <div className="font-medium">{i.tool.name}</div>
          <div className="text-xs text-muted-foreground">{COUNTS.map((c) => `${COUNT_LABEL[c]} ${i[c]}`).join(" · ")}</div>
        </li>
      ))}
    </ul>
  );
}

/** The evidence files, from the declaration's detail (the list leaves them out). */
export function DeclarationFiles({ id }: { id: string }) {
  const detail = useQuery({ queryKey: [...DECLARATIONS_KEY, id], queryFn: () => api<ToolDeclaration>("GET", `/tool-declarations/${id}`) });
  if (detail.isError)
    return (
      <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
        Could not load the files.
        <Button variant="outline" className="h-11" onClick={() => void detail.refetch()}>
          Retry
        </Button>
      </p>
    );
  if (!detail.data) return <Skeleton className="h-8 w-full" />;
  if (!detail.data.files?.length) return <p className="text-sm text-muted-foreground">No files.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {detail.data.files.map((f) => (
        <li key={f.id} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{f.originalName}</span>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Download ${f.originalName}`}
            onClick={() => downloadFile(`/tool-declarations/${id}/files/${f.id}`, f.originalName).catch(() => toast.error("Download failed"))}
          >
            <Download />
          </Button>
        </li>
      ))}
    </ul>
  );
}
