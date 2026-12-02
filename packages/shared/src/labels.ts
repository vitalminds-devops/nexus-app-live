// Display labels for the enums, defined once (docs/design/DESIGN-SYSTEM.md § 7; CRM D24 status vocabulary drift).
import type { CustomerStatus } from './business-center.js';
import type { CallStatus, DeclarationCategory } from './dispatch.js';
import type { HoldReason, JobOrderSource, JobOrderStatus, JobOrderType } from './job-orders.js';
import type { Role } from './roles.js';
import type { KycKind, LeadStatus } from './sales.js';
import type { LocationType, MaterialKind, MovementType, SerialStatus } from './warehouse.js';

export const ROLE_LABEL: Record<Role, string> = {
  SUPER_ADMIN: 'Super Administrator',
  ADMIN: 'Administrator',
  SALES_SUPPORT: 'Sales Support',
  SALES_AGENT: 'Sales Agent',
  DISPATCH: 'Dispatch',
  BC_OFFICER: 'BC Officer',
  TECHNICIAN: 'Technician',
  INVENTORY_STAFF: 'Inventory Staff',
  VIEWER: 'Viewer',
};

export const JOB_ORDER_STATUS_LABEL: Record<JobOrderStatus, string> = {
  FOR_VERIFICATION: 'For verification',
  FOR_VALIDATION: 'For validation',
  FOR_CONFIRMATION: 'For confirmation',
  BLACKLISTED: 'Blacklisted',
  FOR_DISPATCH: 'For dispatch',
  DISPATCHED: 'Dispatched',
  PENDING: 'Pending',
  RESCHEDULED: 'Rescheduled',
  OVERSPAN: 'Overspan',
  FULL_NAP: 'Full NAP',
  FOC_INSTALLED: 'FOC installed',
  ACTIVATED: 'Activated',
  RESOLVED: 'Resolved',
  CANCELLED: 'Cancelled',
};

export const JOB_ORDER_TYPE_LABEL: Record<JobOrderType, string> = {
  ACTIVATION: 'Activation',
  REPAIR: 'Repair',
  MODEM_PULL_OUT: 'Modem pull-out',
  SITE_TRANSFER: 'Site transfer',
  RELOCATION: 'Relocation',
  VISIT: 'Visit',
  REWIRING: 'Rewiring',
  IPTV: 'IPTV',
  OSP: 'OSP',
};

export const JOB_ORDER_SOURCE_LABEL: Record<JobOrderSource, string> = {
  INTERNAL: 'Internal',
  EXTERNAL_CLIENT: 'External client',
  CONVERGE: 'Converge (main office)',
};

export const HOLD_REASON_LABEL: Record<HoldReason, string> = {
  FOR_COMPLIANCE: 'For compliance',
  FOR_PAYMENT: 'For payment',
  FOR_CALLBACK: 'For callback',
  CUSTOMER_RESCHEDULED: 'Customer rescheduled',
  UNREACHABLE: 'Unreachable',
};

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  LEAD: 'Lead',
  OPPORTUNITY: 'Opportunity',
  FINANCIAL_CONCERN: 'Financial concern',
  NOT_INTERESTED: 'Not interested',
  CONNECTED_WITH_OTHER_ISP: 'With another ISP',
  OTHERS: 'Others',
};

export const CUSTOMER_STATUS_LABEL: Record<CustomerStatus, string> = {
  PROSPECT: 'Prospect',
  ACTIVE: 'Active',
  ADS: 'ADS',
  PDS: 'PDS',
  TERMINATED: 'Terminated',
};

export const KYC_KIND_LABEL: Record<KycKind, string> = {
  ID_FRONT: 'ID (front)',
  ID_BACK: 'ID (back)',
  PROOF_OF_BILLING: 'Proof of billing',
  PROPERTY_PICTURE: 'Property picture',
  SAF_FRONT: 'SAF (front)',
  SAF_BACK: 'SAF (back)',
  BUDGET_ALLOCATION: 'Budget allocation',
};

// CBR and PJR stay abbreviated: the legacy screens show them that way and the audit doesn't expand them.
export const CALL_STATUS_LABEL: Record<CallStatus, string> = {
  CONTACTED: 'Contacted',
  BUSY_TONE: 'Busy tone',
  CBR: 'CBR',
  DROPPED_CALL: 'Dropped call',
  INCORRECT_NUMBER: 'Incorrect number',
  PJR: 'PJR',
};

// Legacy spellings (Inventory TechDeclaration.php).
export const DECLARATION_CATEGORY_LABEL: Record<DeclarationCategory, string> = {
  SLI_SLR: 'SLI/SLR',
  OSP: 'OSP',
  FACILITIES: 'Facilities',
};

/** Badge colour per status (DESIGN-SYSTEM § 7). */
export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

export const JOB_ORDER_STATUS_TONE: Record<JobOrderStatus, Tone> = {
  FOR_VERIFICATION: 'info',
  FOR_VALIDATION: 'info',
  FOR_CONFIRMATION: 'info',
  FOR_DISPATCH: 'info',
  DISPATCHED: 'info',
  PENDING: 'warning',
  RESCHEDULED: 'warning',
  FOC_INSTALLED: 'success',
  ACTIVATED: 'success',
  RESOLVED: 'success',
  CANCELLED: 'danger',
  BLACKLISTED: 'danger',
  OVERSPAN: 'danger',
  FULL_NAP: 'danger',
};

export const CUSTOMER_STATUS_TONE: Record<CustomerStatus, Tone> = {
  PROSPECT: 'neutral',
  ACTIVE: 'success',
  ADS: 'warning',
  PDS: 'warning',
  TERMINATED: 'danger',
};

export const MATERIAL_KIND_LABEL: Record<MaterialKind, string> = {
  SERIALIZED: 'Serialized',
  REEL: 'Reel',
  BULK: 'Bulk',
};

export const LOCATION_TYPE_LABEL: Record<LocationType, string> = {
  WAREHOUSE: 'Warehouse',
  CREW: 'Crew',
  OTHER: 'Other',
};

export const SERIAL_STATUS_LABEL: Record<SerialStatus, string> = {
  GOOD: 'Good',
  INSTALLED: 'Installed',
  DEFECTIVE: 'Defective',
  PULLED_OUT: 'Pulled out',
  TERMINATED: 'Terminated',
};

export const SERIAL_STATUS_TONE: Record<SerialStatus, Tone> = {
  GOOD: 'success',
  PULLED_OUT: 'warning',
  DEFECTIVE: 'danger',
  INSTALLED: 'neutral',
  TERMINATED: 'neutral',
};

export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  DELIVERY: 'Delivery',
  TRANSFER_OUT: 'Transfer out',
  TRANSFER_IN: 'Transfer in',
  USAGE: 'Usage',
  USAGE_REVERSAL: 'Usage reversal',
  PULL_OUT: 'Pull-out',
  TERMINATION: 'Termination',
  ADJUSTMENT: 'Adjustment',
};
