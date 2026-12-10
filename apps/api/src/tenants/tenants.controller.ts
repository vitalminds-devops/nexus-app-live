/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ROLES } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission, Roles } from '../auth/decorators.js';
import { uploadInterceptor } from '../files/files.controller.js';
import { CreateTenantDto, UpdateTenantDto } from './tenants.dto.js';
import { TenantsService } from './tenants.service.js';

/** Logos are small: the sidebar shows them at 28 px high. */
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Permission('TENANTS', 'C')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTenantDto) {
    return this.tenants.create(user, dto);
  }

  @Permission('TENANTS', 'R')
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.tenants.list(user);
  }

  @Permission('TENANTS', 'R')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.get(user, id);
  }

  @Permission('TENANTS', 'U')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTenantDto) {
    return this.tenants.update(user, id, dto);
  }

  @Permission('TENANTS', 'U')
  @Put(':id/logo')
  @UseInterceptors(uploadInterceptor(LOGO_MAX_BYTES))
  setLogo(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.tenants.setLogo(user, id, file);
  }

  @Permission('TENANTS', 'U')
  @Delete(':id/logo')
  @HttpCode(204)
  removeLogo(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.removeLogo(user, id);
  }

  // Every signed-in user of the tenant: the sidebar shows the logo to all roles. Scope is checked in the service.
  @Roles(...ROLES)
  @Get(':id/logo')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  logo(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.logo(user, id);
  }
}
