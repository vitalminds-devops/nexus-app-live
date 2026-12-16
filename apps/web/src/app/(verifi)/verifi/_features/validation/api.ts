import { verifiApi } from "../../_shared/api-client";

export interface StartedJob {
  id: string;
  status: string;
  installationType: string;
  revision: number;
  approvedAt: string | null;
  updatedAt: string;
  jobOrder: { id: string; joNumber: string; customerName: string; address: string };
}

export interface StartedJobs {
  page: number;
  pageSize: number;
  total: number;
  /** Per status tab, for the same search and filters whichever tab is open (counted by the server). */
  counts: { all: number; inProgress: number; approved: number };
  rows: StartedJob[];
}

export type ListFilter = { page: number; q?: string; status?: "IN_PROGRESS" | "APPROVED"; serviceType?: "ACTIVATION" | "REPAIR" };

/** Started jobs, newest change first (the Validation screen, section 7). */
export function startedJobs(f: ListFilter) {
  const query = new URLSearchParams({ page: String(f.page) });
  if (f.q) query.set("q", f.q);
  if (f.status) query.set("status", f.status);
  if (f.serviceType) query.set("serviceType", f.serviceType);
  return verifiApi<StartedJobs>("GET", `/jobs?${query}`);
}
