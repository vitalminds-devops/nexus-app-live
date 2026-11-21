import {
  CALL_STATUSES,
  COMMUNICATION_STATUSES,
  CUSTOMER_STATUSES,
  HOLD_REASONS,
  INQUIRY_TYPES,
  JOB_ORDER_STATUSES,
  JOB_ORDER_TYPES,
  KYC_KINDS,
  LEAD_STATUSES,
  LOG_OPTION_KINDS,
  OUTAGE_TYPES,
  OUTBOUND_CALL_TYPES,
  ROLES,
  SALES_STEPS,
  SERVICE_TYPES,
  SURVEY_TYPES,
} from '@nexus/shared';
import {
  CallStatus,
  CommunicationStatus,
  CustomerStatus,
  FileKind,
  HoldReason,
  InquiryType,
  JobOrderStatus,
  JobOrderType,
  LeadStatus,
  LogOptionKind,
  OutageType,
  OutboundCallType,
  Role,
  SalesStep,
  ServiceType,
  SurveyType,
} from './generated/prisma/enums.js';

// CLAUDE.md: enums are defined once in packages/shared and as Prisma enums. This keeps the two equal.
describe('shared enums match the Prisma schema', () => {
  it.each([
    ['Role', ROLES, Role],
    ['JobOrderType', JOB_ORDER_TYPES, JobOrderType],
    ['JobOrderStatus', JOB_ORDER_STATUSES, JobOrderStatus],
    ['HoldReason', HOLD_REASONS, HoldReason],
    ['LeadStatus', LEAD_STATUSES, LeadStatus],
    ['SalesStep', SALES_STEPS, SalesStep],
    ['CallStatus', CALL_STATUSES, CallStatus],
    ['CustomerStatus', CUSTOMER_STATUSES, CustomerStatus],
    ['ServiceType', SERVICE_TYPES, ServiceType],
    ['CommunicationStatus', COMMUNICATION_STATUSES, CommunicationStatus],
    ['LogOptionKind', LOG_OPTION_KINDS, LogOptionKind],
    ['OutboundCallType', OUTBOUND_CALL_TYPES, OutboundCallType],
    ['SurveyType', SURVEY_TYPES, SurveyType],
    ['InquiryType', INQUIRY_TYPES, InquiryType],
    ['OutageType', OUTAGE_TYPES, OutageType],
  ])('%s', (_, shared, prisma) => {
    expect([...shared].sort()).toEqual(Object.values(prisma).sort());
  });

  // FileKind also holds non-KYC kinds as later phases add them.
  it('every KYC kind is a FileKind', () => {
    expect(Object.values(FileKind)).toEqual(expect.arrayContaining([...KYC_KINDS]));
  });
});
