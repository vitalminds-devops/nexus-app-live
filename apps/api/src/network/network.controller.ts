import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { CreateOutageDto, ListOutagesQuery, UpdateOutageDto } from './network.dto.js';
import { NetworkService } from './network.service.js';

@Controller()
export class NetworkController {
  constructor(private readonly network: NetworkService) {}

  @Permission('NETWORK', 'R')
  @Get('outages')
  listOutages(@CurrentUser() user: AuthUser, @Query() q: ListOutagesQuery) {
    return this.network.listOutages(user, q);
  }

  @Permission('NETWORK', 'C')
  @Post('outages')
  createOutage(@CurrentUser() user: AuthUser, @Body() dto: CreateOutageDto) {
    return this.network.createOutage(user, dto);
  }

  @Permission('NETWORK', 'U')
  @Patch('outages/:id')
  updateOutage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOutageDto) {
    return this.network.updateOutage(user, id, dto);
  }
}
