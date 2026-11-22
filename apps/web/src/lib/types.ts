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
  jobOrder: { id: string; joNumber: string; status: JobOrderStatus } | null;
}

export interface Plan {
  id: string;
  family: string;
  name: string;
  requiredKycKinds: KycKind[];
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
