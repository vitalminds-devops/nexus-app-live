import { verifiApi } from "../../_shared/api-client";

/** The job order's status as Dispatch keeps it in Nexus (decision 0013 § 15): VeriFi only shows it. */
export interface DispatchStatus {
  jobOrderId: string;
  type: string;
  status: string;
  completedAt: string | null;
  remarks: string | null;
  latestDispatch: { dispatchDate: string; statusAtEnd: string | null; endedAt: string | null; remarks: string | null } | null;
  expectedOutcome: string;
  completed: boolean;
  sarReady: boolean;
}

export const dispatchStatus = (jobOrderId: string) => verifiApi<DispatchStatus>("GET", `/job-orders/${jobOrderId}/status`);
