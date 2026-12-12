import { EWT_RATES, type EwtRate } from '@nexus/shared';
import { Type } from 'class-transformer';
import { IsDate, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { OmitOnly } from '../common/validation.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Pesos with up to two decimals, as a string (no float rounding). */
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export class UpdatePaymentDto {
  @OmitOnly() @Type(() => Date) @IsDate() collectedAt?: Date;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(50) orNumber?: string;
  @OmitOnly() @Matches(MONEY) amount?: string;
  @IsOptional() @IsIn(EWT_RATES) ewtRate?: EwtRate | null;
  @OmitOnly() @IsUUID() paymentTypeId?: string;
  @IsOptional() @IsUUID() bankId?: string | null;
  @IsOptional() @IsUUID() ibasCodeId?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
}

export class CreatePaymentDto extends UpdatePaymentDto {
  @IsUUID() customerId!: string;
  @Type(() => Date) @IsDate() declare collectedAt: Date;
  @IsString() @MinLength(1) @MaxLength(50) declare orNumber: string;
  @Matches(MONEY) declare amount: string;
  @IsUUID() declare paymentTypeId: string;
}

/** SUPER_ADMIN has no tenant and names one; everyone else uses their own (0004). */
export class TenantQuery {
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListPaymentsQuery extends TenantQuery {
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @IsOptional() @Type(() => Date) @IsDate() to?: Date;
  /** Keyset cursor: the last id of the previous page. */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}

export class DayParam {
  /** Business day, YYYY-MM-DD in the tenant timezone. */
  @Matches(DAY) @IsDateString({ strict: true }) date!: string;
}

export class DayFileParam extends DayParam {
  @IsUUID() fileId!: string;
}

export class SaveDailyDto {
  @IsOptional() @Matches(MONEY) manualTotal?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
}

export class ImportIbasDto {
  /** The collection day the rows count toward. */
  @Matches(DAY) @IsDateString({ strict: true }) collectedOn!: string;
}

export class ListIbasRowsQuery extends TenantQuery {
  @Matches(DAY) @IsDateString({ strict: true }) collectedOn!: string;
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
