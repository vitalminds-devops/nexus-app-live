import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TenantQuery } from '../common/tenant-query.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import {
  CreateCommunicationLogDto,
  CreateCxLogDto,
  CreateInquiryDto,
  CreateOutboundCallDto,
  CreateSurveyCallDto,
  EligibleSurveyQuery,
  ListLogsQuery,
  UpdateCommunicationLogDto,
} from './business-center.dto.js';
import { BusinessCenterService } from './business-center.service.js';

// ADS/PDS lists are GET /customers?status=ADS|PDS. Vocabularies are /log-options (reference data).
@Controller()
export class BusinessCenterController {
  constructor(private readonly bc: BusinessCenterService) {}

  @Permission('BUSINESS_CENTER', 'R')
  @Get('business-center/summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.bc.summary(user, q);
  }

  @Permission('BUSINESS_CENTER', 'R')
  @Get('communication-logs')
  listCommunicationLogs(@CurrentUser() user: AuthUser, @Query() q: ListLogsQuery) {
    return this.bc.listCommunicationLogs(user, q);
  }

  @Permission('BUSINESS_CENTER', 'C')
  @Post('communication-logs')
  createCommunicationLog(@CurrentUser() user: AuthUser, @Body() dto: CreateCommunicationLogDto) {
    return this.bc.createCommunicationLog(user, dto);
  }

  @Permission('BUSINESS_CENTER', 'U')
  @Patch('communication-logs/:id')
  updateCommunicationLog(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCommunicationLogDto) {
    return this.bc.updateCommunicationLog(user, id, dto);
  }

  @Permission('BUSINESS_CENTER', 'R')
  @Get('outbound-calls')
  listOutboundCalls(@CurrentUser() user: AuthUser, @Query() q: ListLogsQuery) {
    return this.bc.listOutboundCalls(user, q);
  }

  @Permission('BUSINESS_CENTER', 'C')
  @Post('outbound-calls')
  createOutboundCall(@CurrentUser() user: AuthUser, @Body() dto: CreateOutboundCallDto) {
    return this.bc.createOutboundCall(user, dto);
  }

  @Permission('BUSINESS_CENTER', 'R')
  @Get('surveys')
  listSurveys(@CurrentUser() user: AuthUser, @Query() q: ListLogsQuery) {
    return this.bc.listSurveys(user, q);
  }

  @Permission('BUSINESS_CENTER', 'R')
  @Get('surveys/eligible-job-orders')
  eligibleForSurvey(@CurrentUser() user: AuthUser, @Query() q: EligibleSurveyQuery) {
    return this.bc.eligibleForSurvey(user, q);
  }

  @Permission('BUSINESS_CENTER', 'C')
  @Post('surveys')
  createSurvey(@CurrentUser() user: AuthUser, @Body() dto: CreateSurveyCallDto) {
    return this.bc.createSurvey(user, dto);
  }

  @Permission('BUSINESS_CENTER', 'R')
  @Get('cx-logs')
  listCxLogs(@CurrentUser() user: AuthUser, @Query() q: ListLogsQuery) {
    return this.bc.listCxLogs(user, q);
  }

  @Permission('BUSINESS_CENTER', 'C')
  @Post('cx-logs')
  createCxLog(@CurrentUser() user: AuthUser, @Body() dto: CreateCxLogDto) {
    return this.bc.createCxLog(user, dto);
  }

  @Permission('BUSINESS_CENTER', 'R')
  @Get('inquiries')
  listInquiries(@CurrentUser() user: AuthUser, @Query() q: ListLogsQuery) {
    return this.bc.listInquiries(user, q);
  }

  @Permission('BUSINESS_CENTER', 'C')
  @Post('inquiries')
  createInquiry(@CurrentUser() user: AuthUser, @Body() dto: CreateInquiryDto) {
    return this.bc.createInquiry(user, dto);
  }
}
