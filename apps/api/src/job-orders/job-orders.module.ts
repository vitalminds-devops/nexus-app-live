import { Module } from '@nestjs/common';
import { JobOrdersController } from './job-orders.controller.js';
import { JobOrdersService } from './job-orders.service.js';

@Module({ controllers: [JobOrdersController], providers: [JobOrdersService] })
export class JobOrdersModule {}
