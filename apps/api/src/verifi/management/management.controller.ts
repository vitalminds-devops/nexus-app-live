import { Controller, Get, Query, StandardSchemaValidationPipe, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { Permission } from '../../auth/decorators.js';
import { CurrentVerifiUser } from '../access/current-verifi-user.decorator.js';
import { VerifiAuthGuard } from '../access/verifi-auth.guard.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { NoStoreInterceptor } from '../shared/no-store.interceptor.js';
import { VerifiExceptionFilter } from '../shared/verifi-exception.filter.js';
import { reportsQuery, reviewQuery, type ReportsQuery, type ReviewQuery } from './management.dto.js';
import { ManagementService } from './management.service.js';

const validate = [new StandardSchemaValidationPipe()];

/** Section 7, ManagementController: requirements and dashboard for both roles; review, reports and overview for admins. */
@Controller('verifi')
@UseGuards(VerifiAuthGuard)
@UseFilters(VerifiExceptionFilter)
@UseInterceptors(NoStoreInterceptor)
export class ManagementController {
  constructor(private readonly management: ManagementService) {}

  @Permission('VERIFI', 'R')
  @Get('requirements')
  requirements() {
    return this.management.requirements();
  }

  @Permission('VERIFI', 'R')
  @Get('dashboard')
  dashboard(@CurrentVerifiUser() user: VerifiUser) {
    return this.management.dashboard(user);
  }

  @Permission('VERIFI', 'A')
  @Get('review')
  review(@CurrentVerifiUser() user: VerifiUser, @Query({ schema: reviewQuery, pipes: validate }) q: ReviewQuery) {
    return this.management.review(user, q.status, q.page);
  }

  @Permission('VERIFI', 'A')
  @Get('reports')
  reports(@CurrentVerifiUser() user: VerifiUser, @Query({ schema: reportsQuery, pipes: validate }) q: ReportsQuery) {
    return this.management.reports(user, q.days);
  }

  @Permission('VERIFI', 'A')
  @Get('admin/overview')
  overview(@CurrentVerifiUser() user: VerifiUser) {
    return this.management.overview(user);
  }
}
