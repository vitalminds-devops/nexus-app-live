import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { tenantList, tenantRead } from '../common/tenant-scope.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import {
  CreateExternalAgentDto,
  CreateLogOptionDto,
  CreateMaterialDto,
  CreateNamedDto,
  CreatePlanDto,
  CreateRemarkClassificationDto,
  CreateSalesSourceDto,
  CreateStockLocationDto,
  CreateToolDto,
  ListReferenceQuery,
  UpdateExternalAgentDto,
  UpdateLogOptionDto,
  UpdateMaterialDto,
  UpdateNamedDto,
  UpdatePlanDto,
  UpdateRemarkClassificationDto,
  UpdateSalesSourceDto,
  UpdateStockLocationDto,
  UpdateToolDto,
} from './reference-data.dto.js';
import { ReferenceDataService } from './reference-data.service.js';

// Tenant reference data: read by the module that uses it (pickers), maintained under SETTINGS (0003).
@Controller()
export class ReferenceDataController {
  constructor(private readonly settings: ReferenceDataService) {}

  @Permission('SALES', 'R')
  @Get('plans')
  listPlans(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'plan', q.includeInactive, tenantList(user, q.tenantId));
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
    return this.settings.list(user, 'salesSource', q.includeInactive, tenantList(user, q.tenantId));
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
    return this.settings.list(user, 'ispProvider', q.includeInactive, tenantList(user, q.tenantId));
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
    return this.settings.list(user, 'salesTeam', q.includeInactive, tenantList(user, q.tenantId));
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
    return this.settings.list(user, 'externalAgent', q.includeInactive, tenantList(user, q.tenantId));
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
    return this.settings.list(user, 'remarkClassification', q.includeInactive, tenantList(user, q.tenantId));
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

  // Warehouse master data (Phase 4), maintained by warehouse staff.
  @Permission('WAREHOUSE', 'R')
  @Get('units')
  listUnits(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'unit', q.includeInactive, tenantRead(user, q.tenantId));
  }
  @Permission('WAREHOUSE', 'C')
  @Post('units')
  createUnit(@CurrentUser() user: AuthUser, @Body() dto: CreateNamedDto) {
    return this.settings.create(user, 'unit', dto);
  }
  @Permission('WAREHOUSE', 'U')
  @Patch('units/:id')
  updateUnit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNamedDto) {
    return this.settings.update(user, 'unit', id, dto);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('categories')
  listCategories(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'category', q.includeInactive, tenantRead(user, q.tenantId));
  }
  @Permission('WAREHOUSE', 'C')
  @Post('categories')
  createCategory(@CurrentUser() user: AuthUser, @Body() dto: CreateNamedDto) {
    return this.settings.create(user, 'category', dto);
  }
  @Permission('WAREHOUSE', 'U')
  @Patch('categories/:id')
  updateCategory(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNamedDto) {
    return this.settings.update(user, 'category', id, dto);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('stock-locations')
  listLocations(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'stockLocation', q.includeInactive, tenantRead(user, q.tenantId));
  }
  @Permission('WAREHOUSE', 'C')
  @Post('stock-locations')
  createLocation(@CurrentUser() user: AuthUser, @Body() dto: CreateStockLocationDto) {
    return this.settings.create(user, 'stockLocation', dto);
  }
  @Permission('WAREHOUSE', 'U')
  @Patch('stock-locations/:id')
  updateLocation(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStockLocationDto) {
    return this.settings.update(user, 'stockLocation', id, dto);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('materials')
  listMaterials(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'material', q.includeInactive, tenantRead(user, q.tenantId));
  }
  @Permission('WAREHOUSE', 'C')
  @Post('materials')
  createMaterial(@CurrentUser() user: AuthUser, @Body() dto: CreateMaterialDto) {
    return this.settings.create(user, 'material', dto);
  }
  @Permission('WAREHOUSE', 'U')
  @Patch('materials/:id')
  updateMaterial(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMaterialDto) {
    return this.settings.update(user, 'material', id, dto);
  }

  // Tools: technicians read the list to declare what they hold; warehouse staff keep the counts.
  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get('tools')
  listTools(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'tool', q.includeInactive, tenantRead(user, q.tenantId));
  }
  @Permission('WAREHOUSE', 'C')
  @Post('tools')
  createTool(@CurrentUser() user: AuthUser, @Body() dto: CreateToolDto) {
    return this.settings.create(user, 'tool', dto);
  }
  @Permission('WAREHOUSE', 'U')
  @Patch('tools/:id')
  updateTool(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateToolDto) {
    return this.settings.update(user, 'tool', id, dto);
  }

  // Business center vocabularies (Phase 5): channels, concerns, actions, CX categories.
  @Permission('BUSINESS_CENTER', 'R')
  @Get('log-options')
  listLogOptions(@CurrentUser() user: AuthUser, @Query() q: ListReferenceQuery) {
    return this.settings.list(user, 'logOption', q.includeInactive, tenantList(user, q.tenantId));
  }
  @Permission('SETTINGS', 'C')
  @Post('log-options')
  createLogOption(@CurrentUser() user: AuthUser, @Body() dto: CreateLogOptionDto) {
    return this.settings.create(user, 'logOption', dto);
  }
  @Permission('SETTINGS', 'U')
  @Patch('log-options/:id')
  updateLogOption(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLogOptionDto) {
    return this.settings.update(user, 'logOption', id, dto);
  }

}
