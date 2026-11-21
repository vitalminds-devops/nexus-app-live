// Must match the Prisma enums of the same names (checked by a test in the API). See DATA-MODEL § Phases 5–7.

/** Inbound communication log classification (legacy technical_logs.service_type). */
export const SERVICE_TYPES = ['TECHNICAL', 'NON_TECHNICAL', 'AFTER_SALES'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

/** Outcome of an inbound communication log. FOR_JO opens a job order. */
export const COMMUNICATION_STATUSES = ['RESOLVED', 'CALLBACK', 'FOR_JO', 'FOR_REQUEST'] as const;
export type CommunicationStatus = (typeof COMMUNICATION_STATUSES)[number];

/** Per-tenant vocabularies for the business center logs and payments (legacy lists not in the audit). */
export const LOG_OPTION_KINDS = ['CHANNEL', 'CONCERN', 'ACTION', 'CX_CATEGORY', 'PAYMENT_TYPE', 'BANK', 'IBAS_CODE'] as const;
export type LogOptionKind = (typeof LOG_OPTION_KINDS)[number];

/** Outbound call-outs go to customers in these statuses; the call type must equal the customer's status. */
export const OUTBOUND_CALL_TYPES = ['ADS', 'PDS'] as const;
export type OutboundCallType = (typeof OUTBOUND_CALL_TYPES)[number];

/** PIS = post-installation survey, PRS = post-repair survey. */
export const SURVEY_TYPES = ['PIS', 'PRS'] as const;
export type SurveyType = (typeof SURVEY_TYPES)[number];

export const INQUIRY_TYPES = ['CLIENT', 'NON_CLIENT'] as const;
export type InquiryType = (typeof INQUIRY_TYPES)[number];

export const OUTAGE_TYPES = ['REPORTED', 'UNREPORTED'] as const;
export type OutageType = (typeof OUTAGE_TYPES)[number];

export const CUSTOMER_STATUSES = ['PROSPECT', 'ACTIVE', 'ADS', 'PDS', 'TERMINATED'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];
