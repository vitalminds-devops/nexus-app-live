import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { DashboardsService } from './dashboards.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { ReportsWorker } from './reports.worker.js';

@Module({ imports: [FilesModule], controllers: [ReportsController], providers: [ReportsService, DashboardsService, ReportsWorker] })
export class ReportsModule {}
