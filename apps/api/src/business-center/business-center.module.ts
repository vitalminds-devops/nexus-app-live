import { Module } from '@nestjs/common';
import { JobOrdersModule } from '../job-orders/job-orders.module.js';
import { BusinessCenterController } from './business-center.controller.js';
import { BusinessCenterService } from './business-center.service.js';

@Module({ imports: [JobOrdersModule], controllers: [BusinessCenterController], providers: [BusinessCenterService] })
export class BusinessCenterModule {}
