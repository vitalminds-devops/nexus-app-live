/// <reference types="multer" />
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StandardSchemaValidationPipe,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Permission } from '../../auth/decorators.js';
import { CurrentVerifiUser } from '../access/current-verifi-user.decorator.js';
import { VerifiAuthGuard } from '../access/verifi-auth.guard.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { NoStoreInterceptor } from '../shared/no-store.interceptor.js';
import { VerifiExceptionFilter } from '../shared/verifi-exception.filter.js';
import { retakeBody, uploadBody, type RetakeBody, type UploadBody } from './photos.dto.js';
import { PhotosService } from './photos.service.js';

// Multer's cap is the highest VERIFI_MAX_UPLOAD_MB allows; the service enforces the configured limit.
const MAX_UPLOAD_CEILING = 30 * 1024 * 1024;

@Controller('verifi')
@UseGuards(VerifiAuthGuard)
@UseFilters(VerifiExceptionFilter)
@UseInterceptors(NoStoreInterceptor)
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Permission('VERIFI', 'C')
  @Post('jobs/:id/photos')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: MAX_UPLOAD_CEILING, files: 1, fields: 10 } }))
  upload(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentVerifiUser() user: VerifiUser,
    @Body({ schema: uploadBody, pipes: [new StandardSchemaValidationPipe()] }) body: UploadBody,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.photos.upload(id, user, body, file);
  }

  // VeriFi admins only (approve = send back): SUPER_ADMIN, ADMIN, DISPATCH (0013 § 7).
  @Permission('VERIFI', 'A')
  @Post('photos/:id/request-retake')
  @HttpCode(200)
  requestRetake(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentVerifiUser() user: VerifiUser,
    @Body({ schema: retakeBody, pipes: [new StandardSchemaValidationPipe()] }) body: RetakeBody,
  ) {
    return this.photos.requestRetake(id, user, body);
  }

  // Both technicians and admins may ask for a photo to be checked again (section 7).
  @Permission('VERIFI', 'R')
  @Post('photos/:id/verify')
  @HttpCode(200)
  verify(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.photos.recheck(id, user);
  }

  @Permission('VERIFI', 'R')
  @Get('photos/:id/content')
  @Header('X-Content-Type-Options', 'nosniff')
  content(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser, @Query('thumbnail') thumbnail?: string) {
    return this.photos.content(id, user, thumbnail === 'true');
  }

  @Permission('VERIFI', 'R')
  @Get('guidelines/:image')
  @Header('X-Content-Type-Options', 'nosniff')
  guideline(@Param('image') image: string) {
    return this.photos.guideline(image);
  }
}
