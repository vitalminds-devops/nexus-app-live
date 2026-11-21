// Must match the Prisma enums of the same names (checked by a test in the API). See 0002, 0006, 0011.

/** Lead outcomes short of a close deal (legacy agent_status minus Close Deal / BC Close Deal). */
export const LEAD_STATUSES = [
  'LEAD',
  'OPPORTUNITY',
  'FINANCIAL_CONCERN',
  'NOT_INTERESTED',
  'CONNECTED_WITH_OTHER_ISP',
  'OTHERS',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const SALES_STEPS = ['TEAM_LEADER', 'STEP_1', 'STEP_2', 'STEP_3'] as const;
export type SalesStep = (typeof SALES_STEPS)[number];

/** KYC documents (legacy client_requirements columns). Which ones a close deal needs is set per plan. */
export const KYC_KINDS = [
  'ID_FRONT',
  'ID_BACK',
  'PROOF_OF_BILLING',
  'PROPERTY_PICTURE',
  'SAF_FRONT',
  'SAF_BACK',
  'BUDGET_ALLOCATION',
] as const;
export type KycKind = (typeof KYC_KINDS)[number];
