/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TenantQuery } from '../common/tenant-query.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { uploadsInterceptor } from '../files/files.controller.js';
import { CreateDeclarationDto, ListDeclarationsQuery, TechniciansQuery } from './tool-declarations.dto.js';
import { ToolDeclarationsService } from './tool-declarations.service.js';

/** Legacy allowed 20 MB per declaration attachment (Inventory API-INTEGRATIONS § 5). */
const DECLARATION_MAX_BYTES = 20 * 1024 * 1024;

@Controller('tool-declarations')
export class ToolDeclarationsController {
  constructor(private readonly declarations: ToolDeclarationsService) {}

  @Permission('TECHNICIAN_PORTAL', 'C')
  @Post()
  @UseInterceptors(uploadsInterceptor(10, DECLARATION_MAX_BYTES))
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDeclarationDto, @UploadedFiles() files: Express.Multer.File[] | undefined) {
    return this.declarations.create(user, dto, files);
  }

  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListDeclarationsQuery) {
    return this.declarations.list(user, q);
  }

  /** Before `:id`, which would take the path as an id. */
  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.declarations.summary(user, q);
  }

  /** Technicians to filter the staff list by. Before `:id`, which would take the path as an id. */
  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get('technicians')
  technicians(@CurrentUser() user: AuthUser, @Query() q: TechniciansQuery) {
    return this.declarations.technicians(user, q);
  }

  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.declarations.get(user, id);
  }

  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get(':id/files/:fileId')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  file(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    return this.declarations.file(user, id, fileId);
  }

  @Permission('TECHNICIAN_PORTAL', 'U')
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.declarations.remove(user, id);
  }
}
