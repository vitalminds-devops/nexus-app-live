import type { ActivationDetails, EvidenceStatus, Scenarios } from "@nexus/verifi-shared";
import { verifiApi } from "../../_shared/api-client";

export interface Finding {
  key: string;
  result: "PASS" | "FAIL" | "UNCERTAIN";
  explanation: string;
}

export interface JobPhoto {
  id: string;
  category: string;
  status: EvidenceStatus;
  capturedAt: string;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  updatedAt: string;
  /** The latest check, if any. */
  verifications: { status: string; summary: string | null; suggestion: string | null; findings: Finding[] | null; createdAt: string }[];
  /** The latest send-back reason, if an administrator sent it back. */
  decisions: { reason: string; createdAt: string }[];
}

export interface JobStep {
  code: string;
  minPhotos: number;
  optional: boolean | null;
  snapshot: { order: number; title: string; instructions: string; checks: string[]; references: number[] };
}

/** The job page (section 7), as `GET /verifi/jobs/:id` returns it. */
export interface Job {
  id: string;
  jobOrderId: string;
  installationType: string;
  scenarios: Partial<Scenarios>;
  activation: Partial<ActivationDetails> | null;
  status: string;
  revision: number;
  updatedAt: string;
  requirements: JobStep[];
  photos: JobPhoto[];
  jobOrder: {
    joNumber: string;
    type: string;
    status: string;
    customerName: string;
    address: string;
    plan: string | null;
    napCode: string | null;
    portNumber: number | null;
    modemSerial: string | null;
    bundleBoxSerial: string | null;
    leader: string | null;
    members: string[];
  };
  requiredDownloadMbps: number | null;
  retakeLimit: number | null;
  sar: { state: "MISSING" | "UNSIGNED" | "COMPLETED"; number: string | null; links: { form: string; pdf: string | null } };
}

export const getJob = (id: string) => verifiApi<Job>("GET", `/jobs/${id}`);
export const startJob = (id: string) => verifiApi<Job>("POST", `/jobs/${id}/start`);
export const saveScenarios = (id: string, revision: number, scenarios: Scenarios) => verifiApi<Job>("PUT", `/jobs/${id}/scenarios`, { revision, scenarios });
export const saveActivation = (id: string, revision: number, activation: ActivationDetails) =>
  verifiApi<Job>("PUT", `/jobs/${id}/activation`, { revision, activation });
export const recheckPhoto = (photoId: string) => verifiApi("POST", `/photos/${photoId}/verify`);
export const submitJob = (id: string) => verifiApi<Job>("POST", `/jobs/${id}/submit`);
