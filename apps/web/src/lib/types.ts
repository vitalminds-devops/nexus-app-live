// Shapes of the API responses the screens read. Field names follow the API; money is a decimal string.
import type { CallStatus, CustomerStatus, DeclarationCategory, HoldReason, JobOrderSource, JobOrderStatus, JobOrderType, KycKind, LeadStatus, Role } from "@nexus/shared";

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
  role?: Role;
}

export interface Customer {
  id: string;
  tenantId: string;
  status: CustomerStatus;
  firstName: string;
  middleName: string | null;
  lastName: string;
  birthday: string | null;
  email: string | null;
  mobileNumber: string | null;
  province: string | null;
  city: string | null;
  barangay: string | null;
  street: string | null;
  provinceCode: string | null;
  cityCode: string | null;
  barangayCode: string | null;
  accountNumber: string | null;
  ibasAccountNumber: string | null;
  orderNumber: string | null;
  creditLimit: string | null;
  paymentTerms: string | null;
  taxId: string | null;
  assignedToId: string | null;
  assignedTo: Person | null;
  createdAt: string;
}

export interface JobOrderSummary {
  id: string;
  openDispatchId: string | null;
  joNumber: string;
  type: JobOrderType;
  status: JobOrderStatus;
  holdReason: HoldReason | null;
  instantInstall: boolean;
  installationSchedule: string | null;
  joAt: string;
  customer: { id: string; firstName: string; lastName: string; accountNumber: string | null; status: CustomerStatus };
  /** Only on the list: the moves this caller may make, as GET /job-orders/:id/transitions returns them. */
  allowedMoves?: AllowedTransition[];
}

export interface Lead {
  id: string;
  tenantId: string;
  status: LeadStatus;
  customerId: string;
  agentId: string | null;
  externalAgentId: string | null;
  existingIspId: string | null;
  remarks: string | null;
  createdAt: string;
  customer: { id: string; firstName: string; lastName: string; mobileNumber: string | null };
  jobOrder: { id: string; joNumber: string; status: JobOrderStatus; plan: Pick<Plan, "family" | "name"> | null } | null;
}

export interface Plan {
  id: string;
  family: string;
  name: string;
  requiredKycKinds: KycKind[];
}

/** A user as the Users screen sees it (GET /users): no password fields ever leave the API. */
export interface UserAccount {
  id: string;
  tenantId: string | null;
  role: Role;
  email: string | null;
  username: string | null;
  firstName: string;
  lastName: string;
  position: string | null;
  department: string | null;
  mobileNumber: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export interface Crew {
  id: string;
  tenantId: string;
  name: string;
  area: string | null;
  leaderId: string | null;
  driverId: string | null;
  isActive: boolean;
  leader: Person | null;
  driver: Person | null;
  members: { user: Person }[];
  stockLocationId: string | null;
  /** Dispatch rows for today's business day, and the ones still out; only the crews list returns them. */
  dispatchesToday?: number;
  dispatchesOpenToday?: number;
}

/** One row of the dispatch board (GET /dispatches?date=): a job order's attempt on that day, with its crew snapshot. */
export interface DispatchRow {
  id: string;
  dispatchedAt: string;
  sequence: number | null;
  municipalityGroup: string | null;
  statusAtEnd: JobOrderStatus | null;
  remarks: string | null;
  jobOrder: {
    id: string;
    joNumber: string;
    type: JobOrderType;
    status: JobOrderStatus;
    installationSchedule: string | null;
    serviceCity: string | null;
    serviceBarangay: string | null;
    serviceStreet: string | null;
    customer: { id: string; firstName: string; lastName: string; mobileNumber: string | null; accountNumber: string | null };
  };
  crew: { id: string; name: string } | null;
  leader: Person | null;
  members: { user: Person }[];
}

export interface Named {
  id: string;
  name: string;
}

export interface FileMeta {
  id: string;
  /** A KycKind on customer files, JO_EVIDENCE on job order attachments. */
  kind: KycKind | "JO_EVIDENCE" | "DECLARATION_EVIDENCE";
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

/** `GET /job-orders/:id/dispatches`: one dispatch attempt with its crew snapshot. */
export interface DispatchAttempt {
  id: string;
  dispatchDate: string;
  dispatchedAt: string;
  statusAtEnd: JobOrderStatus | null;
  endedAt: string | null;
  remarks: string | null;
  crew: { id: string; name: string; stockLocationId: string | null } | null;
  leader: Person | null;
  driver: Person | null;
  members: { user: Person }[];
  remarkClassifications: { classification: { id: string; name: string; parentId: string | null } }[];
}

/** `GET /job-orders/:id/contact-attempts`. Append-only. */
export interface ContactAttempt {
  id: string;
  callStatus: CallStatus;
  remarks: string | null;
  startedAt: string;
  endedAt: string | null;
  createdAt: string;
  createdBy: Person;
}

/** `GET /job-orders/:id/modem-pull-out`; null until someone saves it. serialId is set once the warehouse receives the unit. */
export interface ModemPullOut {
  id: string;
  serialNumber: string | null;
  modemCondition: string | null;
  visitedAt: string | null;
  specialInstruction: string | null;
  remarks: string | null;
  serialId: string | null;
  receivedAt: string | null;
  updatedAt: string;
}

/** `GET /tool-declarations` row; `GET /tool-declarations/:id` adds the files. */
export interface ToolDeclaration {
  id: string;
  category: DeclarationCategory;
  remarks: string | null;
  issueDate: string | null;
  createdAt: string;
  technician: Person;
  items: { toolId: string; good: number; defective: number; missing: number; returned: number; tool: { id: string; name: string } }[];
  files?: FileMeta[];
}

export interface AllowedTransition {
  to: JobOrderStatus;
  requires: string[];
}

export interface JobOrderDetail extends JobOrderSummary {
  tenantId: string;
  planId: string | null;
  salesSourceId: string | null;
  agentId: string | null;
  installationType: string | null;
  closedDealAt: string | null;
  isComplementary: boolean;
  verifiedAt: string | null;
  validatedAt: string | null;
  confirmedAt: string | null;
  serviceProvince: string | null;
  serviceCity: string | null;
  serviceBarangay: string | null;
  serviceStreet: string | null;
  dispatchedAt: string | null;
  completedAt: string | null;
  activatedAt: string | null;
  napCode: string | null;
  napPortNumber: number | null;
  modemSerialNumber: string | null;
  bundleBoxSerialNumber: string | null;
  source: JobOrderSource;
  convergeJoNumber: string | null;
  dispatchRemarks: string | null;
  qualityEvaluation: "STANDARD" | "SUBSTANDARD" | null;
  qualityItems: string[];
}

export interface StatusHistoryEntry {
  id: string;
  fromStatus: JobOrderStatus | null;
  toStatus: JobOrderStatus;
  fromHoldReason: HoldReason | null;
  toHoldReason: HoldReason | null;
  note: string | null;
  createdAt: string;
  createdBy: { id: string; firstName: string; lastName: string };
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  legalName: string | null;
  primaryColor: string | null;
  logoFileId: string | null;
  timezone: string;
  /** PSGC province codes; empty = every province. */
  serviceArea: string[];
  /** A `time` column: 1970-01-01T08:00:00.000Z means 08:00. */
  leadWindowStart: string | null;
  leadWindowEnd: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
