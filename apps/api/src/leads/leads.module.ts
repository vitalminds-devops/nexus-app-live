import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { JobOrdersModule } from '../job-orders/job-orders.module.js';
import { LeadsController } from './leads.controller.js';
import { LeadsService } from './leads.service.js';

@Module({ imports: [CustomersModule, JobOrdersModule], controllers: [LeadsController], providers: [LeadsService] })
export class LeadsModule {}
