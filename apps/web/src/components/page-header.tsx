import type { ReactNode } from "react";

/** Page title, description and actions (DESIGN-SYSTEM § 5.1 header row). */
export function PageHeader({ title, description, actions, count }: { title: string; description?: string; actions?: ReactNode; count?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 wrap-anywhere">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {count && <p className="mt-1.5 text-sm font-medium">{count}</p>}
        {description && <p className="mt-1 text-[15px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}
