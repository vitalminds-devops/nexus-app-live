import { verifiApi } from "../../_shared/api-client";

export interface Overview {
  jobProgress: { notStarted: number; takingPhotos: number; sarSigned: number; withRetakes: number; completed: number };
  photosByDay: { day: string; passed: number; retake: number; pending: number }[];
  allTime: { passed: number; retake: number; pending: number };
  ai: { enabled: boolean; model: string; checksThisMonth: number; passedThisMonth: number; tokensThisMonth: number; callsThisMonth: number; monthlyTokenBudget: number | null };
}

export interface ReviewPhoto {
  id: string;
  category: string;
  status: string;
  createdAt: string;
  technician: string;
  job: { id: string; status: string; joNumber: string; customerName: string };
  verifications: { summary: string | null; suggestion: string | null }[];
  decisions: { reason: string; createdAt: string }[];
}

export interface Review {
  days: number;
  page: number;
  pageSize: number;
  total: number;
  rows: ReviewPhoto[];
}

export interface Reports {
  days: number;
  technicians: { technicianId: string; technician: string; jobsSubmitted: number; photos: number; firstTryPass: number | null; retakes: number; sentBack: number }[];
  mostRetaken: { category: string; retakes: number }[];
}

export type ReviewStatus = "PASSED" | "PENDING" | "RETAKE";

export const overview = () => verifiApi<Overview>("GET", "/admin/overview");
export const review = (status: ReviewStatus | undefined, page: number) =>
  verifiApi<Review>("GET", `/review?${new URLSearchParams({ page: String(page), ...(status && { status }) })}`);
export const reports = (days: 7 | 30) => verifiApi<Reports>("GET", `/reports?days=${days}`);
/** Section 6.7: the photo and its job go back to the technician with this reason. */
export const requestRetake = (photoId: string, reason: string) => verifiApi("POST", `/photos/${photoId}/request-retake`, { reason });
