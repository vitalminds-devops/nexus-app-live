import { Module } from '@nestjs/common';
import { AUDIT_PORT } from '../ports/audit.port.js';
import { CURRENT_USER_PORT } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT } from '../ports/job-orders.port.js';
import { CrmAuditAdapter } from './crm-audit.adapter.js';
import { CrmCurrentUserAdapter } from './crm-current-user.adapter.js';
import { CrmJobOrdersAdapter } from './crm-job-orders.adapter.js';

/** Binds each port to its Nexus adapter. The only module that knows the adapters. */
@Module({
  providers: [
    { provide: CURRENT_USER_PORT, useClass: CrmCurrentUserAdapter },
    { provide: JOB_ORDERS_PORT, useClass: CrmJobOrdersAdapter },
    { provide: AUDIT_PORT, useClass: CrmAuditAdapter },
  ],
  exports: [CURRENT_USER_PORT, JOB_ORDERS_PORT, AUDIT_PORT],
})
export class VerifiAdaptersModule {}
