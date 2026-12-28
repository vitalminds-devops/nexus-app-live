import {
  ADJUSTMENT_KINDS,
  CALL_STATUSES,
  COMMUNICATION_STATUSES,
  CUSTOMER_STATUSES,
  DECLARATION_CATEGORIES,
  HOLD_REASONS,
  INQUIRY_TYPES,
  JOB_ORDER_SOURCES,
  JOB_ORDER_STATUSES,
  JOB_ORDER_TYPES,
  KYC_KINDS,
  LEAD_STATUSES,
  LOCATION_TYPES,
  LOG_OPTION_KINDS,
  MATERIAL_KINDS,
  MOVEMENT_TYPES,
  OUTAGE_TYPES,
  OUTBOUND_CALL_TYPES,
  ROLES,
  SALES_STEPS,
  SERIAL_STATUSES,
  SERVICE_TYPES,
  SURVEY_TYPES,
  WRITE_OFF_REASONS,
} from '@nexus/shared';
import {
  AdjustmentKind,
  CallStatus,
  CommunicationStatus,
  CustomerStatus,
  DeclarationCategory,
  FileKind,
  HoldReason,
  InquiryType,
  JobOrderSource,
  JobOrderStatus,
  JobOrderType,
  LeadStatus,
  LocationType,
  LogOptionKind,
  MaterialKind,
  MovementType,
  OutageType,
  OutboundCallType,
  Role,
  SalesStep,
  SerialStatus,
  ServiceType,
  SurveyType,
  WriteOffReason,
} from './generated/prisma/enums.js';

// CLAUDE.md: enums are defined once in packages/shared and as Prisma enums. This keeps the two equal.
describe('shared enums match the Prisma schema', () => {
  it.each([
    ['Role', ROLES, Role],
    ['JobOrderType', JOB_ORDER_TYPES, JobOrderType],
    ['JobOrderStatus', JOB_ORDER_STATUSES, JobOrderStatus],
    ['JobOrderSource', JOB_ORDER_SOURCES, JobOrderSource],
    ['HoldReason', HOLD_REASONS, HoldReason],
    ['LeadStatus', LEAD_STATUSES, LeadStatus],
    ['SalesStep', SALES_STEPS, SalesStep],
    ['CallStatus', CALL_STATUSES, CallStatus],
    ['DeclarationCategory', DECLARATION_CATEGORIES, DeclarationCategory],
    ['CustomerStatus', CUSTOMER_STATUSES, CustomerStatus],
    ['ServiceType', SERVICE_TYPES, ServiceType],
    ['CommunicationStatus', COMMUNICATION_STATUSES, CommunicationStatus],
    ['LogOptionKind', LOG_OPTION_KINDS, LogOptionKind],
    ['OutboundCallType', OUTBOUND_CALL_TYPES, OutboundCallType],
    ['SurveyType', SURVEY_TYPES, SurveyType],
    ['InquiryType', INQUIRY_TYPES, InquiryType],
    ['OutageType', OUTAGE_TYPES, OutageType],
    ['MaterialKind', MATERIAL_KINDS, MaterialKind],
    ['LocationType', LOCATION_TYPES, LocationType],
    ['SerialStatus', SERIAL_STATUSES, SerialStatus],
    ['MovementType', MOVEMENT_TYPES, MovementType],
    ['AdjustmentKind', ADJUSTMENT_KINDS, AdjustmentKind],
    ['WriteOffReason', WRITE_OFF_REASONS, WriteOffReason],
  ])('%s', (_, shared, prisma) => {
    expect([...shared].sort()).toEqual(Object.values(prisma).sort());
  });

  // FileKind also holds non-KYC kinds as later phases add them.
  it('every KYC kind is a FileKind', () => {
    expect(Object.values(FileKind)).toEqual(expect.arrayContaining([...KYC_KINDS]));
  });
});
