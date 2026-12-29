/// <reference types="multer" />
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth-user.js';
import { TenantQuery } from '../common/tenant-query.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { uploadInterceptor } from '../files/files.controller.js';
import {
  CreateAdjustmentDto,
  CreateDeliveryDto,
  CreateRecoveryDto,
  CreateTransferDto,
  CreateUsageDto,
  ReverseDeliveryDto,
  ReverseUsageDto,
  MovementsQuery,
  ReceivePullOutDto,
  RecoveryLookupQuery,
  RecoverySerialLookupDto,
  SerialLookupDto,
  SerialsQuery,
  StockMovementsQuery,
  StockQuery,
  TransfersQuery,
  UpdateSerialDto,
  UsagesQuery,
} from './warehouse.dto.js';
import { WarehouseSummaryService } from './warehouse-summary.service.js';
import { WarehouseService } from './warehouse.service.js';

// Every stock change goes through WarehouseService → stock.move (0008). There are no edit or delete routes:
// a wrong document is corrected by another document (a transfer back, a usage reversal, an adjustment).
// The one PATCH fixes a serial's number or MAC: audited, and it moves no stock.
@Controller()
export class WarehouseController {
  constructor(
    private readonly warehouse: WarehouseService,
    private readonly summaries: WarehouseSummaryService,
  ) {}

  @Permission('WAREHOUSE', 'C')
  @Post('deliveries')
  deliver(@CurrentUser() user: AuthUser, @Body() dto: CreateDeliveryDto) {
    return this.warehouse.deliver(user, dto);
  }

  @Permission('WAREHOUSE', 'C')
  @Post('transfers')
  transfer(@CurrentUser() user: AuthUser, @Body() dto: CreateTransferDto) {
    return this.warehouse.transfer(user, dto);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('transfers')
  transfers(@CurrentUser() user: AuthUser, @Query() q: TransfersQuery) {
    return this.warehouse.transfers(user, q);
  }

  // The `summary` routes sit ahead of the `:id` routes so the word is not taken for an id.
  @Permission('WAREHOUSE', 'R')
  @Get('transfers/summary')
  transfersSummary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.transfers(user, q.tenantId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('transfers/:id')
  transferById(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.warehouse.transferById(user, id);
  }

  @Permission('WAREHOUSE', 'U')
  @Post('stock-adjustments')
  adjust(@CurrentUser() user: AuthUser, @Body() dto: CreateAdjustmentDto) {
    return this.warehouse.adjust(user, dto);
  }

  /** Fixes a serial's number or MAC (0015); moves no stock, audited. */
  @Permission('WAREHOUSE', 'U')
  @Patch('serials/:id')
  fixSerial(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSerialDto) {
    return this.warehouse.fixSerial(user, id, dto);
  }

  @Permission('USAGE', 'C')
  @Post('job-orders/:id/usage')
  encodeUsage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateUsageDto) {
    return this.warehouse.encodeUsage(user, id, dto);
  }

  @Permission('USAGE', 'R')
  @Get('job-orders/:id/usage')
  usage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.warehouse.usage(user, id);
  }

  @Permission('USAGE', 'R')
  @Get('usages/summary')
  usageSummary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.usage(user, q.tenantId);
  }

  @Permission('USAGE', 'R')
  @Get('usages')
  usages(@CurrentUser() user: AuthUser, @Query() q: UsagesQuery) {
    return this.warehouse.usages(user, q);
  }

  @Permission('USAGE', 'U')
  @Post('job-orders/:id/usage/reverse')
  @HttpCode(200)
  reverseUsage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseUsageDto) {
    return this.warehouse.reverseUsage(user, id, dto.reason, dto.usageId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('stock/balances')
  balances(@CurrentUser() user: AuthUser, @Query() q: StockQuery) {
    return this.warehouse.balances(user, q);
  }

  /** Serialized units per unit of measure (the Stock strip). `stock/summary` below is the per-material overview. */
  @Permission('WAREHOUSE', 'R')
  @Get('stock/kpis')
  stockKpis(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.stock(user, q.tenantId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('stock/movements/summary')
  movementsSummary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.movements(user, q.tenantId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('stock/movements')
  movements(@CurrentUser() user: AuthUser, @Query() q: StockMovementsQuery) {
    return this.warehouse.movements(user, q);
  }

  /** Serials per unit plus the reel figures (the Serials & reels strip). */
  @Permission('WAREHOUSE', 'R')
  @Get('serials/summary')
  serialsSummary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.serialsReels(user, q.tenantId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('serials')
  serials(@CurrentUser() user: AuthUser, @Query() q: SerialsQuery) {
    return this.warehouse.serials(user, q);
  }

  // Exact batch match for scan checks; keep it ahead of any serials/:id route.
  // A scanner fires a lookup per batch; 120/min (global default) is too few for a fast scan session.
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Permission('WAREHOUSE', 'R')
  @Post('serials/lookup')
  @HttpCode(200)
  lookupSerials(@CurrentUser() user: AuthUser, @Body() dto: SerialLookupDto) {
    return this.warehouse.lookupSerials(user, dto);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('reels')
  reels(@CurrentUser() user: AuthUser, @Query() q: StockQuery) {
    return this.warehouse.reels(user, q);
  }

  @Permission('USAGE', 'C')
  @Post('job-orders/:id/modem-pull-out/receive')
  @HttpCode(200)
  receivePullOut(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReceivePullOutDto) {
    return this.warehouse.receivePullOut(user, id, dto);
  }

  @Permission('TERMINATED_SUBSCRIBERS', 'C')
  @Post('terminated-subscriber-recoveries')
  recoverTerminated(@CurrentUser() user: AuthUser, @Body() dto: CreateRecoveryDto) {
    return this.warehouse.recoverTerminated(user, dto);
  }

  @Permission('TERMINATED_SUBSCRIBERS', 'R')
  @Get('terminated-subscriber-recoveries/summary')
  recoveriesSummary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.recoveries(user, q.tenantId);
  }

  @Permission('TERMINATED_SUBSCRIBERS', 'R')
  @Get('terminated-subscriber-recoveries')
  recoveries(@CurrentUser() user: AuthUser, @Query() q: MovementsQuery) {
    return this.warehouse.recoveries(user, q);
  }

  @Permission('TERMINATED_SUBSCRIBERS', 'C')
  @Get('terminated-subscriber-recoveries/locations')
  recoveryLocations(@CurrentUser() user: AuthUser, @Query() q: RecoveryLookupQuery) {
    return this.warehouse.recoveryLocations(user, q);
  }

  @Permission('TERMINATED_SUBSCRIBERS', 'C')
  @Post('terminated-subscriber-recoveries/serial-lookup')
  @HttpCode(200)
  lookupRecoverySerial(@CurrentUser() user: AuthUser, @Body() dto: RecoverySerialLookupDto) {
    return this.warehouse.lookupRecoverySerial(user, dto);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('deliveries')
  deliveries(@CurrentUser() user: AuthUser, @Query() q: MovementsQuery) {
    return this.warehouse.deliveries(user, q);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('deliveries/summary')
  deliveriesSummary(@CurrentUser() user: AuthUser, @Query() q: TenantQuery) {
    return this.summaries.deliveries(user, q.tenantId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('deliveries/:id')
  delivery(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.warehouse.delivery(user, id);
  }

  @Permission('WAREHOUSE', 'U')
  @Post('deliveries/:id/reversal')
  reverseDelivery(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseDeliveryDto) {
    return this.warehouse.reverseDelivery(user, id, dto.reason);
  }

  @Permission('WAREHOUSE', 'C')
  @Post('deliveries/:id/files')
  @UseInterceptors(uploadInterceptor())
  attachToDelivery(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.warehouse.attachToDelivery(user, id, file);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('deliveries/:id/files/:fileId')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  deliveryFile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    return this.warehouse.deliveryFile(user, id, fileId);
  }

  @Permission('WAREHOUSE', 'U')
  @Delete('deliveries/:id/files/:fileId')
  @HttpCode(204)
  removeDeliveryFile(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) {
    return this.warehouse.removeDeliveryFile(user, id, fileId);
  }

  @Permission('WAREHOUSE', 'R')
  @Get('stock/summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: StockQuery) {
    return this.warehouse.summary(user, q);
  }
}
