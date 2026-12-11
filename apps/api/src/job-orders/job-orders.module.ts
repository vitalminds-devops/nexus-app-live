import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { LocationsModule } from '../locations/locations.module.js';
import { JobOrderRecordsController, TechnicianAttachmentsController } from './job-order-records.controller.js';
import { JobOrderRecordsService } from './job-order-records.service.js';
import { JobOrdersController } from './job-orders.controller.js';
import { JobOrdersService } from './job-orders.service.js';
import { SarController } from './sar.controller.js';
import { SarService } from './sar.service.js';

@Module({
  imports: [FilesModule, LocationsModule],
  controllers: [JobOrdersController, JobOrderRecordsController, TechnicianAttachmentsController, SarController],
  providers: [JobOrdersService, JobOrderRecordsService, SarService],
  exports: [JobOrdersService],
})
export class JobOrdersModule {}
