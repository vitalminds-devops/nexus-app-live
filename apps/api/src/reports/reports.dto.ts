import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { REPORT_TYPES, type ReportType } from './definitions.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SOURCES = ['INTERNAL', 'EXTERNAL_CLIENT', 'CONVERGE'] as const;

export class CreateReportDto {
  @IsIn(REPORT_TYPES) type!: ReportType;
  /** Business days, inclusive, in the tenant timezone. Required unless the report is a snapshot. */
  @IsOptional() @Matches(DAY) from?: string;
  @IsOptional() @Matches(DAY) to?: string;
  /** SUPER_ADMIN only (0004). */
  @IsOptional() @IsUUID() tenantId?: string;
}

export class DashboardQuery {
  @Matches(DAY) from!: string;
  @Matches(DAY) to!: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListTargetsQuery {
  @Type(() => Number) @IsInt() @Min(2000) year!: number;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class CreateTargetDto {
  @Matches(MONTH) month!: string;
  @IsString() @MinLength(1) @MaxLength(100) planFamily!: string;
  @IsIn(SOURCES) source!: (typeof SOURCES)[number];
  @IsInt() @Min(0) target!: number;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateTargetDto {
  @IsInt() @Min(0) target!: number;
}
