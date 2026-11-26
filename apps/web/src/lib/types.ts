// Shapes of the API responses the screens read. Field names follow the API; money is a decimal string.
import type { CustomerStatus, HoldReason, JobOrderStatus, JobOrderType, KycKind, LeadStatus, Role } from "@nexus/shared";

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
  joNumber: string;
  type: JobOrderType;
  status: JobOrderStatus;
  holdReason: HoldReason | null;
  instantInstall: boolean;
  installationSchedule: string | null;
  joAt: string;
  customer: { id: string; firstName: string; lastName: string; accountNumber: string | null; status: CustomerStatus };
}

export interface Lead {
  id: string;
  status: LeadStatus;
  customerId: string;
  agentId: string | null;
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
  name: string;
  area: string | null;
  leaderId: string | null;
  driverId: string | null;
  isActive: boolean;
  leader: Person | null;
  driver: Person | null;
  members: { user: Person }[];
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
  kind: KycKind;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface AllowedTransition {
  to: JobOrderStatus;
  requires: string[];
}

export interface JobOrderDetail extends JobOrderSummary {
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
  convergeJoNumber: string | null;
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
