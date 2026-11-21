import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { JobOrdersController } from './job-orders.controller.js';
import { JobOrdersService } from './job-orders.service.js';

@Module({ imports: [FilesModule], controllers: [JobOrdersController], providers: [JobOrdersService], exports: [JobOrdersService] })
export class JobOrdersModule {}
