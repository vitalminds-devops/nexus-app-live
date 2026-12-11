import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { SarMaterialQuery, SubmitSarDto } from './sar.dto.js';
import { SarService } from './sar.service.js';

@Controller('job-orders/:id/sar')
export class SarController {
  constructor(private readonly sar: SarService) {}

  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.sar.get(user, id);
  }

  @Permission('TECHNICIAN_PORTAL', 'U')
  @Put()
  @Header('Cache-Control', 'private, no-store')
  submit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitSarDto,
  ) {
    return this.sar.submit(user, id, dto);
  }

  @Permission('TECHNICIAN_PORTAL', 'U')
  @Get('materials')
  materials(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: SarMaterialQuery,
  ) {
    return this.sar.materials(user, id, query.q ?? '');
  }

  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get('pdf')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  pdf(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.sar.pdf(user, id);
  }
}
