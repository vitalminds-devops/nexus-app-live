import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { DashboardsService } from './dashboards.service.js';
import { CreateReportDto, CreateTargetDto, DashboardQuery, ListReportsQuery, ListTargetsQuery, UpdateTargetDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

// REPORTS gates the routes; each report type and dashboard also needs read access to the module its data comes from.
@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly dashboards: DashboardsService,
  ) {}

  @Permission('REPORTS', 'R')
  @Get('dashboards/sales')
  sales(@CurrentUser() user: AuthUser, @Query() q: DashboardQuery) {
    return this.dashboards.sales(user, q);
  }

  @Permission('REPORTS', 'R')
  @Get('dashboards/dispatch')
  dispatch(@CurrentUser() user: AuthUser, @Query() q: DashboardQuery) {
    return this.dashboards.dispatch(user, q);
  }

  @Permission('REPORTS', 'R')
  @Get('dashboards/business-center')
  businessCenter(@CurrentUser() user: AuthUser, @Query() q: DashboardQuery) {
    return this.dashboards.businessCenter(user, q);
  }

  @Permission('REPORTS', 'R')
  @Get('dashboards/warehouse')
  warehouse(@CurrentUser() user: AuthUser, @Query() q: DashboardQuery) {
    return this.dashboards.warehouse(user, q);
  }

  @Permission('REPORTS', 'R')
  @Get('reports/types')
  types(@CurrentUser() user: AuthUser) {
    return this.reports.types(user);
  }

  @Permission('REPORTS', 'R')
  @Post('reports')
  @HttpCode(202)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto) {
    return this.reports.create(user, dto);
  }

  @Permission('REPORTS', 'R')
  @Get('reports')
  list(@CurrentUser() user: AuthUser, @Query() q: ListReportsQuery) {
    return this.reports.list(user, q.tenantId);
  }

  @Permission('REPORTS', 'R')
  @Get('reports/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.get(user, id);
  }

  @Permission('REPORTS', 'R')
  @Get('reports/:id/file')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  file(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.file(user, id);
  }

  @Permission('SALES', 'R')
  @Get('activation-targets')
  listTargets(@CurrentUser() user: AuthUser, @Query() q: ListTargetsQuery) {
    return this.reports.listTargets(user, q);
  }

  @Permission('SETTINGS', 'C')
  @Post('activation-targets')
  createTarget(@CurrentUser() user: AuthUser, @Body() dto: CreateTargetDto) {
    return this.reports.createTarget(user, dto);
  }

  @Permission('SETTINGS', 'U')
  @Patch('activation-targets/:id')
  updateTarget(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTargetDto) {
    return this.reports.updateTarget(user, id, dto);
  }
}
