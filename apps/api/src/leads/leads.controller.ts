import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TenantQuery } from '../common/tenant-query.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { CloseDealDto, CreateLeadDto, CreateProspectLeadDto, ListLeadsQuery, ProspectRecoveryQuery, UpdateLeadDto } from './leads.dto.js';
import { LeadsService } from './leads.service.js';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Permission('SALES', 'C')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateLeadDto) {
    return this.leads.create(user, dto);
  }

  @Permission('SALES', 'C', { module: 'JOB_ORDERS', action: 'C' })
  @Post('prospect')
  createProspect(@CurrentUser() user: AuthUser, @Body() dto: CreateProspectLeadDto) {
    return this.leads.createProspect(user, dto);
  }

  @Permission('SALES', 'C', { module: 'JOB_ORDERS', action: 'C' })
  @Get('prospect/:submissionId')
  recoverProspect(@CurrentUser() user: AuthUser, @Param('submissionId', new ParseUUIDPipe({ version: '4' })) submissionId: string, @Query() query: ProspectRecoveryQuery) {
    return this.leads.recoverProspect(user, submissionId, query.tenantId);
  }

  @Permission('SALES', 'R')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListLeadsQuery) {
    return this.leads.list(user, query);
  }

  @Permission('SALES', 'R')
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.leads.summary(user, q);
  }

  @Permission('SALES', 'R')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.get(user, id);
  }

  @Permission('SALES', 'U')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto) {
    return this.leads.update(user, id, dto);
  }

  // The job order rules (who may open a close deal, required fields, KYC) are the job-orders service's.
  @Permission('SALES', 'U')
  @Post(':id/close-deal')
  @HttpCode(200)
  closeDeal(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseDealDto) {
    return this.leads.closeDeal(user, id, dto);
  }
}
