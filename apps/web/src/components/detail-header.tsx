import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { cn } from "cn";

/** Detail page head (spec rule 9): crumbs, title with status, meta line, page actions. Crumb hrefs carry the list's filters. */
export function DetailHeader({ crumbs, title, mono, status, meta, actions }: {
  crumbs: { label: string; href?: string }[];
  title: ReactNode;
  mono?: boolean;
  status?: ReactNode;
  meta?: ReactNode[];
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6">
      <Breadcrumb className="mb-3">
        <BreadcrumbList>
          {crumbs.map((c, i) => (
            <Fragment key={`${i}-${c.label}`}>
              {i > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {c.href && i < crumbs.length - 1 ? <BreadcrumbLink asChild><Link href={c.href}>{c.label}</Link></BreadcrumbLink> : <BreadcrumbPage>{c.label}</BreadcrumbPage>}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className={cn("text-3xl font-bold tracking-tight", mono && "font-mono")}>{title}</h1>
            {status}
          </div>
          {meta && meta.length > 0 && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {meta.map((m, i) => <Fragment key={i}>{i > 0 && <span aria-hidden>·</span>}<span>{m}</span></Fragment>)}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
