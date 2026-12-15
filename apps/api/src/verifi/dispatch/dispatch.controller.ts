import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { Permission } from '../../auth/decorators.js';
import { CurrentVerifiUser } from '../access/current-verifi-user.decorator.js';
import { VerifiAuthGuard } from '../access/verifi-auth.guard.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { NoStoreInterceptor } from '../shared/no-store.interceptor.js';
import { VerifiExceptionFilter } from '../shared/verifi-exception.filter.js';
import { ListDispatchesQuery } from './dispatch.dto.js';
import { DispatchService } from './dispatch.service.js';

@Controller('verifi')
@UseGuards(VerifiAuthGuard)
@UseFilters(VerifiExceptionFilter)
@UseInterceptors(NoStoreInterceptor)
export class DispatchController {
  constructor(
    private readonly dispatches: DispatchService,
    private readonly jobs: JobsService,
  ) {}

  @Permission('VERIFI', 'R')
  @Get('dispatches')
  list(@CurrentVerifiUser() user: VerifiUser, @Query() q: ListDispatchesQuery) {
    return this.dispatches.list(user, q);
  }

  // Read-only: Dispatch sets the status in Nexus (decision 0013 § 15).
  @Permission('VERIFI', 'R')
  @Get('job-orders/:jobOrderId/status')
  status(@Param('jobOrderId', ParseUUIDPipe) jobOrderId: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.dispatches.status(jobOrderId, user);
  }

  // Read permission: an admin only looks the job up; a technician's first open creates it (assignment checked).
  @Permission('VERIFI', 'R')
  @Post('job-orders/:jobOrderId/open')
  @HttpCode(200)
  open(@Param('jobOrderId', ParseUUIDPipe) jobOrderId: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.jobs.open(jobOrderId, user);
  }
}
