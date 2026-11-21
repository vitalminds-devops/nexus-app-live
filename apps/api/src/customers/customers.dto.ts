import { IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { OmitOnly } from '../common/validation.js';

const STATUSES = ['PROSPECT', 'ACTIVE', 'TERMINATED'] as const;

export class UpdateCustomerDto {
  @OmitOnly() @IsIn(STATUSES) status?: (typeof STATUSES)[number];
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) firstName?: string;
  @IsOptional() @IsString() @MaxLength(100) middleName?: string | null;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) lastName?: string;
  @IsOptional() @IsDateString({ strict: true }) birthday?: string | null;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string | null;
  @IsOptional() @IsString() @MaxLength(30) mobileNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(100) province?: string | null;
  @IsOptional() @IsString() @MaxLength(100) city?: string | null;
  @IsOptional() @IsString() @MaxLength(100) barangay?: string | null;
  @IsOptional() @IsString() @MaxLength(300) street?: string | null;
  @IsOptional() @IsString() @MaxLength(50) accountNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(50) ibasAccountNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(50) orderNumber?: string | null;
}

export class CreateCustomerDto extends UpdateCustomerDto {
  @IsString() @MinLength(1) @MaxLength(100) declare firstName: string;
  @IsString() @MinLength(1) @MaxLength(100) declare lastName: string;
  // SUPER_ADMIN only (0004).
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListCustomersQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}
