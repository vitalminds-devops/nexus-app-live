import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TenantQuery } from '../common/tenant-query.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { CreateJobOrderDto, HoldDto, ListJobOrdersQuery, TransitionDto } from './job-orders.dto.js';
import { JobOrdersService } from './job-orders.service.js';

// Per-transition role rules (0002) are enforced in the service on top of the module permission.
@Controller('job-orders')
export class JobOrdersController {
  constructor(private readonly jobOrders: JobOrdersService) {}

  @Permission('JOB_ORDERS', 'C')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateJobOrderDto) {
    return this.jobOrders.create(user, dto);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListJobOrdersQuery) {
    return this.jobOrders.list(user, query);
  }

  // Declared before ':id' so "counts" is not taken for an id.
  @Permission('JOB_ORDERS', 'R')
  @Get('counts')
  counts(@CurrentUser() user: AuthUser) {
    return this.jobOrders.counts(user);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.jobOrders.summary(user, q);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.jobOrders.get(user, id);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get(':id/history')
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.jobOrders.history(user, id);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get(':id/transitions')
  transitions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.jobOrders.transitions(user, id);
  }

  @Permission('JOB_ORDERS', 'U')
  @Post(':id/transitions')
  @HttpCode(200)
  transition(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TransitionDto) {
    return this.jobOrders.transition(user, id, dto);
  }

  @Permission('JOB_ORDERS', 'U')
  @Post(':id/hold')
  @HttpCode(200)
  hold(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HoldDto) {
    return this.jobOrders.hold(user, id, dto);
  }
}
