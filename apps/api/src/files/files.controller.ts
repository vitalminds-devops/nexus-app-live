/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { KYC_KINDS, type KycKind } from '@nexus/shared';
import { IsIn } from 'class-validator';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { CustomersService } from '../customers/customers.service.js';
import { FilesService, MAX_UPLOAD_BYTES } from './files.service.js';

class UploadKycDto {
  @IsIn(KYC_KINDS) kind!: KycKind;
}

/** Without a storage option multer keeps the upload in memory, which the byte sniff and sha256 need. */
export const uploadInterceptor = (maxBytes = MAX_UPLOAD_BYTES) => FileInterceptor('file', { limits: { fileSize: maxBytes, files: 1 } });
export const uploadsInterceptor = (maxFiles: number, maxBytes = MAX_UPLOAD_BYTES) =>
  FilesInterceptor('files', maxFiles, { limits: { fileSize: maxBytes, files: maxFiles } });

// Files are never public (0006): every route is behind the JWT guard and the owner's scope (customers.get 404s otherwise).
@Controller('customers/:customerId/kyc-files')
export class KycFilesController {
  constructor(
    private readonly files: FilesService,
    private readonly customers: CustomersService,
  ) {}

  @Permission('KYC_FILES', 'C')
  @Post()
  @UseInterceptors(uploadInterceptor())
  async upload(
    @CurrentUser() user: AuthUser,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UploadKycDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const customer = await this.customers.get(user, customerId);
    return this.files.store(user, { type: 'CUSTOMER_KYC', id: customer.id, tenantId: customer.tenantId }, dto.kind, file);
  }

  @Permission('KYC_FILES', 'R')
  @Get()
  async list(@CurrentUser() user: AuthUser, @Param('customerId', ParseUUIDPipe) customerId: string) {
    await this.customers.get(user, customerId);
    return this.files.list('CUSTOMER_KYC', customerId);
  }

  @Permission('KYC_FILES', 'R')
  @Get(':fileId')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async download(
    @CurrentUser() user: AuthUser,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ) {
    await this.customers.get(user, customerId);
    return this.files.download('CUSTOMER_KYC', customerId, fileId);
  }

  @Permission('KYC_FILES', 'U')
  @Delete(':fileId')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ) {
    await this.customers.get(user, customerId);
    await this.files.remove(user, 'CUSTOMER_KYC', customerId, fileId);
  }
}
