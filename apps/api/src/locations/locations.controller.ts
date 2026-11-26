import { Controller, Get, Query } from '@nestjs/common';
import { ROLES } from '@nexus/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { ListLocationsQuery } from './locations.dto.js';
import { LocationsService } from './locations.service.js';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  // Platform reference data; every signed-in role may fill in an address.
  @Roles(...ROLES)
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListLocationsQuery) {
    return this.locations.list(user, q.parent, q.all);
  }
}
