import { ADJUSTMENT_KINDS, MOVEMENT_TYPES, SERIAL_STATUSES, WRITE_OFF_REASONS, type AdjustmentKind, type MovementType, type SerialStatus, type WriteOffReason } from '@nexus/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsDate,
  IsIn,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
  ValidateNested,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Each item carries what its material kind needs: SERIALIZED → serials, REEL → reels / meters, BULK → quantity.
// The service checks the combination against the material.

const trimOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

export class DeliverySerialDto {
  @IsString() @MinLength(1) @MaxLength(100) serialNo!: string;
  @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(50) macAddress?: string;
}

export class DeliveryReelDto {
  @IsString() @MinLength(1) @MaxLength(100) reelNo!: string;
  @IsOptional() @IsString() @MaxLength(100) serialNo?: string;
  /** Legacy fixed every reel at 2000 m; it is the default here, not a rule (0008). */
  @IsOptional() @IsInt() @Min(1) @Max(100_000) meters?: number;
}

export class DeliveryItemDto {
  @IsUUID() materialId!: string;
  @IsOptional() @IsInt() @Min(1) quantity?: number;
  @IsOptional() @ValidateNested({ each: true }) @Type(() => DeliverySerialDto) @ArrayMaxSize(2000) serials?: DeliverySerialDto[];
  @IsOptional() @ValidateNested({ each: true }) @Type(() => DeliveryReelDto) @ArrayMaxSize(500) reels?: DeliveryReelDto[];
}

export class CreateDeliveryDto {
  @IsUUID() locationId!: string;
  @Matches(DAY) deliveryDate!: string;
  @IsOptional() @IsString() @MaxLength(50) mrfNumber?: string;
  @IsOptional() @IsString() @MaxLength(50) shippingNumber?: string;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
  @ValidateNested({ each: true }) @Type(() => DeliveryItemDto) @ArrayMinSize(1) @ArrayMaxSize(200) items!: DeliveryItemDto[];
  @IsOptional() @IsUUID() tenantId?: string;
}

const trimmed = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value);

export class TransferItemDto {
  @IsUUID() materialId!: string;
  @IsOptional() @IsInt() @Min(1) quantity?: number;
  @IsOptional() @IsUUID(undefined, { each: true }) @ArrayUnique() @ArrayMaxSize(2000) serialIds?: string[];
  @IsOptional() @IsUUID(undefined, { each: true }) @ArrayUnique() @ArrayMaxSize(500) reelIds?: string[];
  @IsOptional() @Transform(trimmed) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(100, { each: true }) @ArrayUnique() @ArrayMaxSize(2000) serialNos?: string[];
  @IsOptional() @Transform(trimmed) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(100, { each: true }) @ArrayUnique() @ArrayMaxSize(500) reelNos?: string[];
}

export class CreateTransferDto {
  @IsUUID() fromLocationId!: string;
  @IsUUID() toLocationId!: string;
  @IsString() @MinLength(1) @MaxLength(2000) remarks!: string;
  @ValidateNested({ each: true }) @Type(() => TransferItemDto) @ArrayMinSize(1) @ArrayMaxSize(200) items!: TransferItemDto[];
}

export class UsageItemDto {
  @IsUUID() materialId!: string;
  @IsOptional() @IsInt() @Min(1) quantity?: number;
  @IsOptional() @IsUUID() serialId?: string;
  @IsOptional() @IsUUID() reelId?: string;
  @IsOptional() @IsInt() @Min(1) meters?: number;
  /** The customer's old unit that this one replaces; it comes back as DEFECTIVE to the usage location. */
  @IsOptional() @IsUUID() oldSerialId?: string;
}

export class CreateUsageDto {
  /** Defaults to the stock location of the crew on the JO's latest dispatch. */
  @IsOptional() @IsUUID() locationId?: string;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
  @ValidateNested({ each: true }) @Type(() => UsageItemDto) @ArrayMinSize(1) @ArrayMaxSize(100) items!: UsageItemDto[];
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One class for every kind (0015); the service checks which fields the kind takes, like CreateDeliveryDto. */
export class CreateAdjustmentDto {
  /** Defaults to COUNT. */
  @IsOptional() @IsIn(ADJUSTMENT_KINDS) kind?: AdjustmentKind;
  // COUNT; SERIAL_FOUND uses materialId and locationId too
  @IsOptional() @IsUUID() materialId?: string;
  @IsOptional() @IsUUID() locationId?: string;
  @IsOptional() @IsInt() @NotEquals(0) @Min(-1_000_000) @Max(1_000_000) quantityDelta?: number;
  // SERIAL_WRITE_OFF
  @IsOptional() @IsUUID() serialId?: string;
  @IsOptional() @IsIn(WRITE_OFF_REASONS) reasonCode?: WriteOffReason;
  // SERIAL_FOUND
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) serialNo?: string;
  @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(50) macAddress?: string;
  // REEL_SET: expectedMeters is the remaining length the user saw
  @IsOptional() @IsUUID() reelId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100_000) meters?: number;
  @IsOptional() @IsInt() @Min(0) expectedMeters?: number;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}

/** Fixes a serial's number or MAC (0015). `macAddress: null` clears the MAC. */
export class UpdateSerialDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) serialNo?: string;
  @IsOptional() @Transform(trimOrNull) @IsString() @MaxLength(50) macAddress?: string | null;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}

export class StockQuery {
  @IsOptional() @IsUUID() tenantId?: string;
  @IsOptional() @IsUUID() materialId?: string;
  @IsOptional() @IsUUID() locationId?: string;
}

export class MovementsQuery extends StockQuery {
  @IsOptional() @IsUUID() sourceId?: string;
  /** Keyset cursor: the last id of the previous page (ids are time-ordered UUID v7). */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}

export class StockMovementsQuery extends MovementsQuery {
  @IsOptional() @IsIn(MOVEMENT_TYPES) type?: MovementType;
}

export class ReverseUsageDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @MinLength(1) @MaxLength(500) reason!: string;
  /** The usage the caller saw; a different live usage means a stale screen. */
  @IsOptional() @IsUUID() usageId?: string;
}

export class ReverseDeliveryDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(500) reason!: string;
}

export class UsagesQuery {
  @IsOptional() @IsUUID() materialId?: string;
  @IsOptional() @IsUUID() locationId?: string;
  @IsOptional() @Matches(DAY) from?: string;
  @IsOptional() @Matches(DAY) to?: string;
  /** Job order number or serial number, any case. */
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value)) @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() includeReversed?: boolean;
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class TransfersQuery {
  @IsOptional() @IsUUID() tenantId?: string;
  @IsOptional() @IsUUID() fromLocationId?: string;
  @IsOptional() @IsUUID() toLocationId?: string;
  /** Tenant-local days, like UsagesQuery. */
  @IsOptional() @Matches(DAY) from?: string;
  @IsOptional() @Matches(DAY) to?: string;
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class SerialsQuery extends MovementsQuery {
  @IsOptional() @IsIn(SERIAL_STATUSES) status?: SerialStatus;
  @IsOptional() @IsString() @MaxLength(100) serialNo?: string;
}

export class ReceivePullOutDto {
  /** The customer's installed unit that the crew brought back. */
  @IsUUID() serialId!: string;
  @IsUUID() locationId!: string;
}

export class CreateRecoveryDto {
  @IsUUID() customerId!: string;
  @IsUUID() serialId!: string;
  @IsUUID() locationId!: string;
  @Type(() => Date) @IsDate() pulledOutAt!: Date;
  @IsOptional() @IsString() @MaxLength(100) crewName?: string;
  @IsOptional() @IsString() @MaxLength(50) napCode?: string;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
}

export class RecoveryLookupQuery {
  @IsOptional() @IsUUID() tenantId?: string;
}

export class RecoverySerialLookupDto extends RecoveryLookupQuery {
  @IsUUID() customerId!: string;
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(100) serialNo!: string;
}

export class SerialLookupDto {
  @IsOptional() @Transform(trimmed) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(100, { each: true }) @ArrayUnique() @ArrayMaxSize(2000) serialNos?: string[];
  @IsOptional() @Transform(trimmed) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(100, { each: true }) @ArrayUnique() @ArrayMaxSize(2000) macAddresses?: string[];
  @IsOptional() @IsUUID() materialId?: string;
  @IsOptional() @IsUUID() locationId?: string;
  @IsOptional() @IsUUID() tenantId?: string;
}
