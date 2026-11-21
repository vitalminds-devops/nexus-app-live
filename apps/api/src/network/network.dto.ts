import { OUTAGE_TYPES, type OutageType } from '@nexus/shared';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { OmitOnly } from '../common/validation.js';

export class UpdateOutageDto {
  @OmitOnly() @IsIn(OUTAGE_TYPES) type?: OutageType;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(300) area?: string;
  @OmitOnly() @Type(() => Date) @IsDate() startedAt?: Date;
  /** Set = resolved. */
  @IsOptional() @Type(() => Date) @IsDate() resolvedAt?: Date | null;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
}

export class CreateOutageDto extends UpdateOutageDto {
  @IsIn(OUTAGE_TYPES) declare type: OutageType;
  @IsString() @MinLength(1) @MaxLength(300) declare area: string;
  @Type(() => Date) @IsDate() declare startedAt: Date;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListOutagesQuery {
  /** true = open outages only, false = resolved only. */
  @IsOptional() @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value)) @IsBoolean() open?: boolean;
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
