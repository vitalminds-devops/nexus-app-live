import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { LocationsModule } from '../locations/locations.module.js';
import { JobOrderRecordsController, TechnicianAttachmentsController } from './job-order-records.controller.js';
import { JobOrderRecordsService } from './job-order-records.service.js';
import { JobOrdersController } from './job-orders.controller.js';
import { JobOrdersService } from './job-orders.service.js';

@Module({
  imports: [FilesModule, LocationsModule],
  controllers: [JobOrdersController, JobOrderRecordsController, TechnicianAttachmentsController],
  providers: [JobOrdersService, JobOrderRecordsService],
  exports: [JobOrdersService],
})
export class JobOrdersModule {}
