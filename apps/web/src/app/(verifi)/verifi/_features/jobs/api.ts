import { verifiApi } from "../../_shared/api-client";

/** One dispatch of the day's list (section 6.2), as `GET /verifi/dispatches` returns it. */
export interface DispatchRow {
  dispatchId: string;
  dispatchDate: string;
  sequence: number | null;
  dispatchStatus: string;
  jobOrder: { id: string; joNumber: string; type: string; status: string; customerName: string; address: string };
  leader: string | null;
  members: string[];
  verifiJob: { id: string; status: string; revision: number; updatedAt: string } | null;
  sar: { id: string; number: string } | null;
}

export interface DispatchPage {
  date: string;
  page: number;
  pageSize: number;
  total: number;
  rows: DispatchRow[];
}

export const dispatches = (date: string | undefined, page = 1) => {
  const query = new URLSearchParams({ page: String(page), ...(date && { date }) });
  return verifiApi<DispatchPage>("GET", `/dispatches?${query}`);
};

/** Home's counts (ManagementController): today's dispatches, SARs not yet completed, photos to retake. */
export const dashboard = () => verifiApi<{ jobsToday: number; sarsToSign: number; retakes: number }>("GET", "/dashboard");

/** Opens (and for a technician, creates) the VeriFi job of a job order. */
export const openJob = (jobOrderId: string) => verifiApi<{ id: string }>("POST", `/job-orders/${jobOrderId}/open`);
