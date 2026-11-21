/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { KYC_KINDS, type KycKind } from '@nexus/shared';
import { IsIn } from 'class-validator';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { FilesService, MAX_UPLOAD_BYTES } from './files.service.js';

class UploadKycDto {
  @IsIn(KYC_KINDS) kind!: KycKind;
}

// Without a storage option multer keeps the upload in memory, which the byte sniff and sha256 need.
// Files are never public (0006): every route is behind the JWT guard and the owner's read scope.
@Controller()
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Permission('KYC_FILES', 'C')
  @Post('customers/:id/kyc-files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UploadKycDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.files.uploadKyc(user, id, dto.kind, file);
  }

  @Permission('KYC_FILES', 'R')
  @Get('customers/:id/kyc-files')
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.listKyc(user, id);
  }

  @Permission('KYC_FILES', 'R')
  @Get('files/:id')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  download(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.download(user, id);
  }

  @Permission('KYC_FILES', 'U')
  @Delete('files/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.remove(user, id);
  }
}
