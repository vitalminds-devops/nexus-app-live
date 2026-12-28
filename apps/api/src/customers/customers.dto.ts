import { CUSTOMER_STATUSES, type CustomerStatus } from '@nexus/shared';
import { Type } from 'class-transformer';
import { IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { OmitOnly } from '../common/validation.js';
import { PSGC_CODE } from '../locations/locations.dto.js';

class CustomerFieldsDto {
  @OmitOnly() @IsIn(CUSTOMER_STATUSES) status?: CustomerStatus;
  @IsOptional() @IsString() @MaxLength(100) middleName?: string | null;
  @IsOptional() @IsDateString({ strict: true }) birthday?: string | null;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string | null;
  @IsOptional() @IsString() @MaxLength(30) mobileNumber?: string | null;
  // PSGC codes; the names are copied from psgc_locations. Sending any of the three replaces all three.
  @IsOptional() @Matches(PSGC_CODE) provinceCode?: string | null;
  @IsOptional() @Matches(PSGC_CODE) cityCode?: string | null;
  @IsOptional() @Matches(PSGC_CODE) barangayCode?: string | null;
  @IsOptional() @IsString() @MaxLength(300) street?: string | null;
  @IsOptional() @IsString() @MaxLength(50) accountNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(50) ibasAccountNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(50) orderNumber?: string | null;
  /** Pesos as a decimal string (QUI-2). */
  @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) creditLimit?: string | null;
  @IsOptional() @IsString() @MaxLength(100) paymentTerms?: string | null;
  @IsOptional() @IsString() @MaxLength(50) taxId?: string | null;
  /** An active user of the same tenant who looks after the account. */
  @IsOptional() @IsUUID() assignedToId?: string | null;
}

export class UpdateCustomerDto extends CustomerFieldsDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) firstName?: string;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) lastName?: string;
}

export class CreateCustomerDto extends CustomerFieldsDto {
  @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
  // SUPER_ADMIN only (0004).
  @IsOptional() @IsUUID() tenantId?: string;
}

export class DuplicateCheckDto {
  @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
  @IsOptional() @IsDateString({ strict: true }) birthday?: string | null;
  @IsOptional() @IsString() @MaxLength(30) mobileNumber?: string | null;
  /** The customer being edited, so it does not match itself. */
  @IsOptional() @IsUUID() excludeId?: string;
  // SUPER_ADMIN only (0004).
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListCustomersQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() tenantId?: string;
  /** ADS / PDS = the business center call-out lists (CRM F16). */
  @IsOptional() @IsIn(CUSTOMER_STATUSES) status?: CustomerStatus;
  /** Keyset cursor: the last id of the previous page (newest first). */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
