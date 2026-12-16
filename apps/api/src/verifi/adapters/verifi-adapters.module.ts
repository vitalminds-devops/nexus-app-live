import { Module } from '@nestjs/common';
import { FilesModule } from '../../files/files.module.js';
import { AUDIT_PORT } from '../ports/audit.port.js';
import { CURRENT_USER_PORT } from '../ports/current-user.port.js';
import { FILES_PORT } from '../ports/files.port.js';
import { JOB_ORDERS_PORT } from '../ports/job-orders.port.js';
import { SAR_RECORDS_PORT } from '../ports/sar-records.port.js';
import { VISION_PORT } from '../ports/vision.port.js';
import { VerifiConfigModule } from '../verifi-config.module.js';
import { ClaudeVisionAdapter } from './claude-vision.adapter.js';
import { CrmAuditAdapter } from './crm-audit.adapter.js';
import { CrmCurrentUserAdapter } from './crm-current-user.adapter.js';
import { CrmFilesAdapter } from './crm-files.adapter.js';
import { CrmJobOrdersAdapter } from './crm-job-orders.adapter.js';
import { CrmSarRecordsAdapter } from './crm-sar-records.adapter.js';

/** Binds each port to its Nexus adapter. The only module that knows the adapters. */
@Module({
  imports: [FilesModule, VerifiConfigModule],
  providers: [
    { provide: CURRENT_USER_PORT, useClass: CrmCurrentUserAdapter },
    { provide: JOB_ORDERS_PORT, useClass: CrmJobOrdersAdapter },
    { provide: AUDIT_PORT, useClass: CrmAuditAdapter },
    { provide: FILES_PORT, useClass: CrmFilesAdapter },
    { provide: VISION_PORT, useClass: ClaudeVisionAdapter },
    { provide: SAR_RECORDS_PORT, useClass: CrmSarRecordsAdapter },
  ],
  exports: [CURRENT_USER_PORT, JOB_ORDERS_PORT, AUDIT_PORT, FILES_PORT, VISION_PORT, SAR_RECORDS_PORT],
})
export class VerifiAdaptersModule {}
