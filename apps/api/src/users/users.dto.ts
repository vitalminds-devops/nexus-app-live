import { ROLES, SALES_STEPS, type Role, type SalesStep } from '@nexus/shared';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { OmitOnly } from '../common/validation.js';

export class UpdateUserDto {
  @OmitOnly() @IsIn(ROLES) role?: Role;
  // email and username may be cleared (null), but not both (checked in the service).
  @IsOptional() @IsEmail() @MaxLength(254) email?: string | null;
  @IsOptional() @Matches(/^[a-zA-Z0-9._-]{3,50}$/) username?: string | null;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) firstName?: string;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) lastName?: string;
  @IsOptional() @IsString() @MaxLength(100) position?: string | null;
  @IsOptional() @IsString() @MaxLength(100) department?: string | null;
  @IsOptional() @IsString() @MaxLength(30) mobileNumber?: string | null;
  // Sales workforce attributes (0011).
  @IsOptional() @IsUUID() salesTeamId?: string | null;
  @IsOptional() @IsIn(SALES_STEPS) salesStep?: SalesStep | null;
  @IsOptional() @IsString() @MaxLength(50) employmentType?: string | null;
  @IsOptional() @IsString() @MaxLength(100) office?: string | null;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}

export class CreateUserDto extends UpdateUserDto {
  @IsIn(ROLES) declare role: Role;
  @IsString() @MinLength(1) @MaxLength(100) declare firstName: string;
  @IsString() @MinLength(1) @MaxLength(100) declare lastName: string;
  // SUPER_ADMIN only: the tenant to create the user in. Ignored for everyone else (0004).
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListUsersQuery {
  @IsOptional() @IsIn(ROLES) role?: Role;
  @IsOptional() @IsUUID() tenantId?: string;
}
