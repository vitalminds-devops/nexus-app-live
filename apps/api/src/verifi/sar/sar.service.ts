import { Inject, Injectable } from '@nestjs/common';
import { sarState, sarSubmitBlocker } from '../domain/sar.js';
import { SAR_RECORDS_PORT, type SarRecordsPort } from '../ports/sar-records.port.js';
import type { VerifiTx } from '../shared/verifi-tx.js';

/**
 * The job order's Nexus SAR as VeriFi sees it (decision 0013 § 4, M9). The form, its revisions and its PDF stay Nexus's:
 * VeriFi links to them (the Nexus SAR component in M14) and never stores or renders a second SAR.
 */
@Injectable()
export class SarService {
  constructor(@Inject(SAR_RECORDS_PORT) private readonly records: SarRecordsPort) {}

  /** The SAR summary for the job page: its state, and where Nexus serves it (API paths, relative to the API base). */
  async summary(tenantId: string | null, jobOrderId: string) {
    const sar = await this.records.find(tenantId, jobOrderId);
    return {
      state: sarState(sar),
      id: sar?.id ?? null,
      number: sar?.number ?? null,
      revision: sar?.revision ?? null,
      submittedAt: sar?.submittedAt ?? null,
      signedBy: sar?.signedBy ?? { engineer: false, customer: false },
      links: { form: `/job-orders/${jobOrderId}/sar`, pdf: sar ? `/job-orders/${jobOrderId}/sar/pdf` : null },
    };
  }

  /** Many job orders' SAR states in one query (the admin overview and the dashboard), by job order id. */
  async states(tenantId: string | null, jobOrderIds: string[]) {
    const sars = await this.records.findMany(tenantId, jobOrderIds);
    return new Map(jobOrderIds.map((id) => [id, sarState(sars.get(id) ?? null)] as const));
  }

  /** The SAR as submit decides on it, read and share-locked inside submit's transaction (see SarRecordsPort.findLocked). */
  lockedRecord(tx: VerifiTx, tenantId: string | null, jobOrderId: string) {
    return this.records.findLocked(tx, tenantId, jobOrderId);
  }

  /** The job order's Nexus SAR record, or null when none was submitted (submit decides on it: domain/submit.ts). */
  record(tenantId: string | null, jobOrderId: string) {
    return this.records.find(tenantId, jobOrderId);
  }

  /** Why the job can't be submitted yet because of its SAR, or null. */
  async submitBlocker(tenantId: string | null, jobOrderId: string) {
    return sarSubmitBlocker(await this.records.find(tenantId, jobOrderId));
  }
}
