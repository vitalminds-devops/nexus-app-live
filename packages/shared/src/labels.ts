// Display labels for the enums, defined once (docs/design/DESIGN-SYSTEM.md § 7; CRM D24 status vocabulary drift).
import type { CustomerStatus, LogOptionKind } from './business-center.js';
import type { CallStatus, DeclarationCategory } from './dispatch.js';
import type { HoldReason, JobOrderSource, JobOrderStatus, JobOrderType } from './job-orders.js';
import type { Role } from './roles.js';
import type { Module } from './permissions.js';
import type { KycKind, LeadStatus, SalesStep } from './sales.js';
import type { AdjustmentKind, LocationType, MaterialKind, MovementType, ReversalBlockReason, SerialStatus, WriteOffReason } from './warehouse.js';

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

/** Permission modules (0003), as Settings → Role access names them. */
export const MODULE_LABEL: Record<Module, string> = {
  TENANTS: 'Tenant settings',
  USERS: 'Users',
  JOB_ORDERS: 'Job orders and customers',
  SALES: 'Sales pipeline',
  KYC_FILES: 'KYC files',
  DISPATCH: 'Dispatch',
  CONTACT_ATTEMPTS: 'Call logs',
  TECHNICIAN_PORTAL: 'Technician portal and tool declarations',
  WAREHOUSE: 'Warehouse',
  USAGE: 'Material usage',
  TERMINATED_SUBSCRIBERS: 'Terminated-subscriber recoveries',
  BUSINESS_CENTER: 'Business center',
  COLLECTIONS: 'Collections',
  NETWORK: 'Network and outages',
  REPORTS: 'Dashboards and reports',
  SETTINGS: 'Settings and reference data',
  VERIFI: 'VeriFi photo verification',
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

export const SALES_STEP_LABEL: Record<SalesStep, string> = {
  TEAM_LEADER: 'Team leader',
  STEP_1: 'Step 1',
  STEP_2: 'Step 2',
  STEP_3: 'Step 3',
};

/** Per-tenant vocabularies kept in log_options (Business center and Collections). */
export const LOG_OPTION_KIND_LABEL: Record<LogOptionKind, string> = {
  CHANNEL: 'Channels',
  CONCERN: 'Concerns',
  ACTION: 'Actions',
  CX_CATEGORY: 'CX categories',
  PAYMENT_TYPE: 'Payment types',
  BANK: 'Banks',
  IBAS_CODE: 'IBAS codes',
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
  DELIVERY_REVERSAL: 'Delivery reversal',
};

export const ADJUSTMENT_KIND_LABEL: Record<AdjustmentKind, string> = {
  COUNT: 'Count',
  SERIAL_WRITE_OFF: 'Write off',
  SERIAL_FOUND: 'Found',
  REEL_SET: 'Reel remaining',
  SERIAL_RESTORE: 'Restore',
};

export const WRITE_OFF_REASON_LABEL: Record<WriteOffReason, string> = {
  LOST: 'Lost',
  DAMAGED: 'Damaged',
  OTHER: 'Other',
};

/** Why a delivery line stops its reversal (shown after the serial or reel number, or after the material for bulk). */
export const REVERSAL_BLOCK_REASON_LABEL: Record<ReversalBlockReason, string> = {
  SERIAL_NOT_GOOD: 'no longer in good condition',
  MOVED: 'moved to another location',
  HAS_OTHER_MOVEMENTS: 'has other stock movements',
  REEL_USED: 'meters already used',
  BULK_SHORT: 'not enough left on hand',
};
