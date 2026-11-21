import { Module } from '@nestjs/common';
import { JobOrdersModule } from '../job-orders/job-orders.module.js';
import { WarehouseController } from './warehouse.controller.js';
import { WarehouseService } from './warehouse.service.js';

@Module({ imports: [JobOrdersModule], controllers: [WarehouseController], providers: [WarehouseService] })
export class WarehouseModule {}
