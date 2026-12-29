import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsBoolean, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { TenantQuery } from '../common/tenant-query.js';
import { OmitOnly } from '../common/validation.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class UpdateCrewDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(100) area?: string | null;
  @IsOptional() @IsUUID() leaderId?: string | null;
  @IsOptional() @IsUUID() driverId?: string | null;
  /** Where the crew's stock lives; usage draws from it by default (Phase 4). */
  @IsOptional() @IsUUID() stockLocationId?: string | null;
  /** Replaces the current members. Dispatch records keep their own snapshot. */
  @OmitOnly() @IsUUID(undefined, { each: true }) @ArrayUnique() @ArrayMaxSize(50) memberIds?: string[];
  @OmitOnly() @IsBoolean() isActive?: boolean;
}

export class CreateCrewDto extends UpdateCrewDto {
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListCrewsQuery {
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() includeInactive?: boolean;
}

export class BoardQuery {
  /** Business day, YYYY-MM-DD (today's or tomorrow's board). */
  @Matches(DAY) date!: string;
}

export class DispatchSummaryQuery extends TenantQuery {
  /** Business day, YYYY-MM-DD; today in the tenant's timezone when omitted. */
  @IsOptional() @Matches(DAY) date?: string;
}

export class SequenceDto {
  @Matches(DAY) date!: string;
  /** The day's dispatch rows in board order; sequence = position + 1. */
  @IsUUID(undefined, { each: true }) @ArrayUnique() @ArrayMaxSize(500) dispatchIds!: string[];
}

export class UpdateDispatchRowDto {
  @IsOptional() @IsString() @MaxLength(100) municipalityGroup?: string | null;
}
