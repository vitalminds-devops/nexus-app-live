import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { JobOrdersModule } from '../job-orders/job-orders.module.js';
import { WarehouseController } from './warehouse.controller.js';
import { WarehouseSummaryService } from './warehouse-summary.service.js';
import { WarehouseService } from './warehouse.service.js';

@Module({ imports: [JobOrdersModule, FilesModule], controllers: [WarehouseController], providers: [WarehouseService, WarehouseSummaryService] })
export class WarehouseModule {}
