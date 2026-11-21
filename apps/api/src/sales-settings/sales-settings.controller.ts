import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import {
  CreateExternalAgentDto,
  CreateNamedDto,
  CreatePlanDto,
  CreateRemarkClassificationDto,
  CreateSalesSourceDto,
  ListReferenceQuery,
  UpdateExternalAgentDto,
  UpdateNamedDto,
  UpdatePlanDto,
  UpdateRemarkClassificationDto,
  UpdateSalesSourceDto,
} from './sales-settings.dto.js';
import { SalesSettingsService } from './sales-settings.service.js';

// Tenant reference data: read by the module that uses it (pickers), maintained under SETTINGS (0003).
@Controller()
export class SalesSettingsController {
  constructor(private readonly settings: SalesSettingsService) {}

  @Permission('SALES', 'R')
  @Get('plans')
  listPlans(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'plan', q.includeInactive);
  }
  @Permission('SETTINGS', 'C')
  @Post('plans')
  createPlan(@CurrentUser() user: AuthUser, @Body() dto: CreatePlanDto) {
    return this.settings.create(user, 'plan', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('plans/:id')
  updatePlan(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) {
    return this.settings.update(user, 'plan', id, dto);
  }

  @Permission('SALES', 'R')
  @Get('sales-sources')
  listSources(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'salesSource', q.includeInactive);
  }
  @Permission('SETTINGS', 'C')
  @Post('sales-sources')
  createSource(@CurrentUser() user: AuthUser, @Body() dto: CreateSalesSourceDto) {
    return this.settings.create(user, 'salesSource', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('sales-sources/:id')
  updateSource(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSalesSourceDto) {
    return this.settings.update(user, 'salesSource', id, dto);
  }

  @Permission('SALES', 'R')
  @Get('isp-providers')
  listIsps(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'ispProvider', q.includeInactive);
  }
  @Permission('SETTINGS', 'C')
  @Post('isp-providers')
  createIsp(@CurrentUser() user: AuthUser, @Body() dto: CreateNamedDto) {
    return this.settings.create(user, 'ispProvider', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('isp-providers/:id')
  updateIsp(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNamedDto) {
    return this.settings.update(user, 'ispProvider', id, dto);
  }

  @Permission('SALES', 'R')
  @Get('sales-teams')
  listTeams(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'salesTeam', q.includeInactive);
  }
  @Permission('SETTINGS', 'C')
  @Post('sales-teams')
  createTeam(@CurrentUser() user: AuthUser, @Body() dto: CreateNamedDto) {
    return this.settings.create(user, 'salesTeam', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('sales-teams/:id')
  updateTeam(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNamedDto) {
    return this.settings.update(user, 'salesTeam', id, dto);
  }

  @Permission('SALES', 'R')
  @Get('external-agents')
  listAgents(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'externalAgent', q.includeInactive);
  }
  @Permission('SETTINGS', 'C')
  @Post('external-agents')
  createAgent(@CurrentUser() user: AuthUser, @Body() dto: CreateExternalAgentDto) {
    return this.settings.create(user, 'externalAgent', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('external-agents/:id')
  updateAgent(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExternalAgentDto) {
    return this.settings.update(user, 'externalAgent', id, dto);
  }

  // Dispatch vocabulary (Phase 3), read by whoever reads the dispatch board.
  @Permission('DISPATCH', 'R')
  @Get('remark-classifications')
  listRemarkClassifications(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'remarkClassification', q.includeInactive);
  }
  @Permission('SETTINGS', 'C')
  @Post('remark-classifications')
  createRemarkClassification(@CurrentUser() user: AuthUser, @Body() dto: CreateRemarkClassificationDto) {
    return this.settings.create(user, 'remarkClassification', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('remark-classifications/:id')
  updateRemarkClassification(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRemarkClassificationDto) {
    return this.settings.update(user, 'remarkClassification', id, dto);
  }
}
