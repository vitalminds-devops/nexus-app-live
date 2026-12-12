/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { uploadInterceptor } from '../files/files.controller.js';
import { MAX_IBAS_UPLOAD_BYTES } from '../files/files.service.js';
import {
  CreatePaymentDto,
  DayFileParam,
  DayParam,
  ImportIbasDto,
  ListIbasRowsQuery,
  ListPaymentsQuery,
  SaveDailyDto,
  TenantQuery,
  UpdatePaymentDto,
} from './collections.dto.js';
import { CollectionsService } from './collections.service.js';

@Controller()
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Permission('COLLECTIONS', 'R')
  @Get('payments')
  listPayments(@CurrentUser() user: AuthUser, @Query() q: ListPaymentsQuery) {
    return this.collections.listPayments(user, q);
  }

  @Permission('COLLECTIONS', 'R')
  @Get('payments/options')
  paymentOptions(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.collections.paymentOptions(user, q.tenantId);
  }

  @Permission('COLLECTIONS', 'C')
  @Post('payments')
  createPayment(@CurrentUser() user: AuthUser, @Body() dto: CreatePaymentDto) {
    return this.collections.createPayment(user, dto);
  }

  @Permission('COLLECTIONS', 'U')
  @Patch('payments/:id')
  updatePayment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePaymentDto) {
    return this.collections.updatePayment(user, id, dto);
  }

  @Permission('COLLECTIONS', 'U')
  @Delete('payments/:id')
  @HttpCode(204)
  removePayment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.collections.removePayment(user, id);
  }

  @Permission('COLLECTIONS', 'C')
  @Post('ibas-imports')
  @UseInterceptors(uploadInterceptor(MAX_IBAS_UPLOAD_BYTES))
  importIbas(@CurrentUser() user: AuthUser, @Query() q: TenantQuery, @Body() dto: ImportIbasDto, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.collections.importIbas(user, q.tenantId, dto.collectedOn, file);
  }

  @Permission('COLLECTIONS', 'R')
  @Get('ibas-imports')
  listIbasImports(@CurrentUser() user: AuthUser) {
    return this.collections.listIbasImports(user);
  }

  @Permission('COLLECTIONS', 'R')
  @Get('ibas-imports/:id/file')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  ibasFile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.collections.ibasFile(user, id);
  }

  @Permission('COLLECTIONS', 'R')
  @Get('ibas-rows')
  listIbasRows(@CurrentUser() user: AuthUser, @Query() q: ListIbasRowsQuery) {
    return this.collections.listIbasRows(user, q);
  }

  @Permission('COLLECTIONS', 'R')
  @Get('collection-days/:date')
  day(@CurrentUser() user: AuthUser, @Param() p: DayParam, @Query() q: TenantQuery) {
    return this.collections.day(user, q.tenantId, p.date);
  }

  @Permission('COLLECTIONS', 'U')
  @Put('collection-days/:date')
  saveDay(@CurrentUser() user: AuthUser, @Param() p: DayParam, @Query() q: TenantQuery, @Body() dto: SaveDailyDto) {
    return this.collections.saveDay(user, q.tenantId, p.date, dto);
  }

  @Permission('COLLECTIONS', 'A')
  @Post('collection-days/:date/verify')
  @HttpCode(200)
  verifyDay(@CurrentUser() user: AuthUser, @Param() p: DayParam, @Query() q: TenantQuery) {
    return this.collections.verifyDay(user, q.tenantId, p.date);
  }

  @Permission('COLLECTIONS', 'A')
  @Post('collection-days/:date/approve')
  @HttpCode(200)
  approveDay(@CurrentUser() user: AuthUser, @Param() p: DayParam, @Query() q: TenantQuery) {
    return this.collections.approveDay(user, q.tenantId, p.date);
  }

  @Permission('COLLECTIONS', 'A')
  @Post('collection-days/:date/reopen')
  @HttpCode(200)
  reopenDay(@CurrentUser() user: AuthUser, @Param() p: DayParam, @Query() q: TenantQuery) {
    return this.collections.reopenDay(user, q.tenantId, p.date);
  }

  @Permission('COLLECTIONS', 'U')
  @Post('collection-days/:date/files')
  @UseInterceptors(uploadInterceptor())
  attachToDay(@CurrentUser() user: AuthUser, @Param() p: DayParam, @Query() q: TenantQuery, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.collections.attachToDay(user, q.tenantId, p.date, file);
  }

  @Permission('COLLECTIONS', 'R')
  @Get('collection-days/:date/files/:fileId')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  dayFile(@CurrentUser() user: AuthUser, @Param() p: DayFileParam, @Query() q: TenantQuery) {
    return this.collections.dayFile(user, q.tenantId, p.date, p.fileId);
  }

  @Permission('COLLECTIONS', 'U')
  @Delete('collection-days/:date/files/:fileId')
  @HttpCode(204)
  removeDayFile(@CurrentUser() user: AuthUser, @Param() p: DayFileParam, @Query() q: TenantQuery) {
    return this.collections.removeDayFile(user, q.tenantId, p.date, p.fileId);
  }
}
