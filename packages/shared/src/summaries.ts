// Response shapes of the KPI-strip summary endpoints (`GET /<area>/summary`). Every number is a count, or a sum
// within ONE unit: a strip never adds across units, so unit-bearing figures come as one line per unit.

export interface JobOrdersSummary {
  /** FOR_VERIFICATION, FOR_VALIDATION and FOR_CONFIRMATION. */
  toVerify: number;
  forDispatch: number;
  /** DISPATCHED and the open results of a visit (PENDING, RESCHEDULED, OVERSPAN, FULL_NAP, FOC_INSTALLED). */
  inField: number;
  /** ACTIVATED with `activatedAt` in the current month of the tenant's timezone. */
  activatedThisMonth: number;
}

export interface CustomersSummary {
  total: number;
  active: number;
  prospects: number;
  newThisMonth: number;
}

export interface LeadsSummary {
  leads: number;
  opportunities: number;
  /** Leads whose job order closed its deal this month. */
  closedThisMonth: number;
  /** FINANCIAL_CONCERN, NOT_INTERESTED, CONNECTED_WITH_OTHER_ISP. */
  lost: number;
}

export interface DispatchSummary {
  /** Business day (tenant timezone) the numbers are for. */
  date: string;
  dispatches: number;
  /** Not yet ended. */
  stillOut: number;
  finished: number;
  activeCrews: number;
}

export interface BusinessCenterSummary {
  communicationLogs: { thisMonth: number; open: number; resolved: number; withJobOrder: number };
  outboundCalls: { thisMonth: number; ads: number; pds: number; contacted: number };
  surveys: { thisMonth: number; pis: number; prs: number; contacted: number };
  cxLogs: { thisMonth: number; customers: number; pis: number; prs: number };
  inquiries: { thisMonth: number; client: number; nonClient: number; total: number };
}

/** Serialized units only, one line per unit of measure. */
export interface SerialUnitLine {
  unit: string;
  inWarehouses: number;
  withCrews: number;
  defective: number;
  pulledOut: number;
}
export interface StockSummary {
  units: SerialUnitLine[];
}

export interface SerialUnitStatusLine {
  unit: string;
  inStock: number;
  installed: number;
  defective: number;
  pulledOut: number;
}
export interface SerialsReelsSummary {
  serials: SerialUnitStatusLine[];
  reels: { count: number; metersLeft: number; nearlyEmpty: number; onCrews: number };
}

export interface DeliveriesSummary {
  thisMonth: number;
  received: number;
  reversed: number;
  withoutDocuments: number;
}

/** `moved` counts transfer lines (items), never quantities. */
export interface TransfersSummary {
  thisMonth: number;
  moved: number;
  toCrews: number;
  betweenWarehouses: number;
}

/** Counts of ledger lines this month by type, never summed quantities. */
export interface MovementsSummary {
  received: number;
  used: number;
  transferred: number;
  adjusted: number;
}

export interface UsageSummary {
  thisMonth: number;
  materialsUsed: number;
  customersServed: number;
  undone: number;
}

export interface RecoveriesSummary {
  thisMonth: number;
  backInStock: number;
  defective: number;
  customers: number;
}

export interface ToolDeclarationsSummary {
  declarations: number;
  technicians: number;
  withFiles: number;
  withoutFiles: number;
}
