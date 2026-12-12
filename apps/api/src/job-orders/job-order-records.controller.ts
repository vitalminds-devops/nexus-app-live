/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { uploadInterceptor } from '../files/files.controller.js';
import { CreateContactAttemptDto, UpsertModemPullOutDto } from './job-order-records.dto.js';
import { JobOrderRecordsService } from './job-order-records.service.js';
import { UpdateJobOrderDispatchDto } from './job-orders.dto.js';
import { JobOrdersService } from './job-orders.service.js';

@Controller('job-orders/:id')
export class JobOrderRecordsController {
  constructor(
    private readonly records: JobOrderRecordsService,
    private readonly jobOrders: JobOrdersService,
  ) {}

  @Permission('JOB_ORDERS', 'R')
  @Get('dispatches')
  dispatches(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.dispatches(user, id);
  }

  @Permission('DISPATCH', 'U')
  @Put('dispatch')
  updateDispatch(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJobOrderDispatchDto) {
    return this.jobOrders.updateDispatch(user, id, dto);
  }

  @Permission('CONTACT_ATTEMPTS', 'R')
  @Get('contact-attempts')
  contactAttempts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.contactAttempts(user, id);
  }

  @Permission('CONTACT_ATTEMPTS', 'C')
  @Post('contact-attempts')
  addContactAttempt(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateContactAttemptDto) {
    return this.records.addContactAttempt(user, id, dto);
  }

  @Permission('JOB_ORDERS', 'U')
  @Post('attachments')
  @UseInterceptors(uploadInterceptor())
  attach(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.records.attach(user, id, file);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get('attachments')
  attachments(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.records.attachments(user, id);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get('attachments/:fileId')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  attachment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    return this.records.attachment(user, id, fileId);
  }

  @Permission('JOB_ORDERS', 'U')
  @Delete('attachments/:fileId')
  @HttpCode(204)
  removeAttachment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    return this.records.removeAttachment(user, id, fileId);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get('modem-pull-out')
  @Header('Content-Type', 'application/json')
  async modemPullOut(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    // Nest sends an empty body for null. Send the JSON literal for clients that parse this response.
    return (await this.records.modemPullOut(user, id)) ?? 'null';
  }

  @Permission('JOB_ORDERS', 'U')
  @Put('modem-pull-out')
  saveModemPullOut(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpsertModemPullOutDto) {
    return this.records.saveModemPullOut(user, id, dto);
  }
}

/**
 * Field evidence from the crew (decided 2026-12-01): a technician uploads attachments to a job order they went out on,
 * as leader or member of any dispatch attempt (the JO read scope). Removing stays with JOB_ORDERS U.
 */
@Controller('technician/job-orders/:id/attachments')
export class TechnicianAttachmentsController {
  constructor(private readonly records: JobOrderRecordsService) {}

  @Permission('TECHNICIAN_PORTAL', 'C')
  @Post()
  @UseInterceptors(uploadInterceptor())
  attach(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.records.attach(user, id, file);
  }
}
