import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TenantQuery } from '../common/tenant-query.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { CreateCustomerDto, DuplicateCheckDto, ListCustomersQuery, UpdateCustomerDto } from './customers.dto.js';
import { CustomersService } from './customers.service.js';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Permission('JOB_ORDERS', 'C')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomerDto) {
    return this.customers.create(user, dto);
  }

  /** POST keeps the personal data out of URLs; it reads only. The roles that may create a customer may also create a lead. */
  @Permission('JOB_ORDERS', 'C')
  @HttpCode(200)
  @Post('duplicate-check')
  duplicateCheck(@CurrentUser() user: AuthUser, @Body() dto: DuplicateCheckDto) {
    return this.customers.duplicateCheck(user, dto);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListCustomersQuery) {
    return this.customers.list(user, query);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.customers.summary(user, q);
  }

  @Permission('JOB_ORDERS', 'R')
  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(user, id);
  }

  @Permission('JOB_ORDERS', 'U')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto) {
    return this.customers.update(user, id, dto);
  }
}
