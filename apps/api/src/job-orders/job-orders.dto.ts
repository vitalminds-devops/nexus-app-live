import { HOLD_REASONS, JOB_ORDER_SOURCES, JOB_ORDER_STATUSES, JOB_ORDER_TYPES, type HoldReason, type JobOrderSource, type JobOrderStatus, type JobOrderType } from '@nexus/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { PSGC_CODE } from '../locations/locations.dto.js';

const QUALITY = ['STANDARD', 'SUBSTANDARD'] as const;

/** Job order fields without the customer (a communication log supplies its own). */
export class JobOrderFieldsDto {
  @IsIn(JOB_ORDER_TYPES) type!: JobOrderType;
  @IsOptional() @IsIn(JOB_ORDER_SOURCES) source?: JobOrderSource;
  // Sales owner. Forced to the caller for SALES_AGENT.
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsUUID() externalAgentId?: string;
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsString() @MaxLength(100) installationType?: string;
  @IsOptional() @IsUUID() salesSourceId?: string;
  @IsOptional() @IsBoolean() isComplementary?: boolean;
  @IsOptional() @Type(() => Date) @IsDate() closedDealAt?: Date;
  @IsOptional() @Type(() => Date) @IsDate() installationSchedule?: Date;
  // ACTIVATION only: skips Sales and starts in For dispatch, with the close deal's plan, source, type and KYC (0002).
  @IsOptional() @IsBoolean() instantInstall?: boolean;
  // PSGC codes. Without any of them, the service address is the customer's.
  @IsOptional() @Matches(PSGC_CODE) serviceProvinceCode?: string;
  @IsOptional() @Matches(PSGC_CODE) serviceCityCode?: string;
  @IsOptional() @Matches(PSGC_CODE) serviceBarangayCode?: string;
  @IsOptional() @IsString() @MaxLength(300) serviceStreet?: string;
  @IsOptional() @IsString() @MaxLength(50) convergeJoNumber?: string;
  @IsOptional() @IsString() @MaxLength(2000) dispatchRemarks?: string;
}

export class CreateJobOrderDto extends JobOrderFieldsDto {
  @IsUUID() customerId!: string;
}

/** Crew for a dispatch (see dispatches.ts). Leader, driver and members default to the crew's. */
export class CrewDto {
  @IsOptional() @IsUUID() crewId?: string;
  @IsOptional() @IsUUID() leaderId?: string;
  @IsOptional() @IsUUID() driverId?: string | null;
  @IsOptional() @IsUUID(undefined, { each: true }) @ArrayMaxSize(50) memberIds?: string[];
  @IsOptional() @IsUUID(undefined, { each: true }) @ArrayMaxSize(50) remarkClassificationIds?: string[];
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
  @IsOptional() @Type(() => Date) @IsDate() dispatchedAt?: Date;
}

export class UpdateJobOrderDispatchDto extends CrewDto {
  @IsOptional() @IsUUID() expectedDispatchId?: string;
}

export class TransitionDto extends CrewDto {
  @IsOptional() @IsUUID() expectedDispatchId?: string;
  @IsIn(JOB_ORDER_STATUSES) to!: JobOrderStatus;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(2000) note?: string;
  @IsOptional() @Type(() => Date) @IsDate() installationSchedule?: Date;
  @IsOptional() @Type(() => Date) @IsDate() completedAt?: Date;
  @IsOptional() @Type(() => Date) @IsDate() activatedAt?: Date;
  @IsOptional() @IsString() @MaxLength(50) napCode?: string;
  @IsOptional() @IsInt() @Min(0) napPortNumber?: number;
  @IsOptional() @IsString() @MaxLength(100) modemSerialNumber?: string;
  @IsOptional() @IsString() @MaxLength(100) bundleBoxSerialNumber?: string;
  @IsOptional() @IsString() @MaxLength(50) convergeJoNumber?: string;
  @IsOptional() @IsString() @MaxLength(50) accountNumber?: string;
  @IsOptional() @IsString() @MaxLength(50) orderNumber?: string;
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsIn(QUALITY) qualityEvaluation?: (typeof QUALITY)[number];
  @IsOptional() @IsString({ each: true }) @MaxLength(200, { each: true }) @ArrayMaxSize(50) qualityItems?: string[];
}

export class HoldDto {
  // null releases the hold.
  @IsOptional() @IsIn(HOLD_REASONS) holdReason!: HoldReason | null;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(2000) note?: string;
}

export class ListJobOrdersQuery {
  @IsOptional() @IsIn(JOB_ORDER_STATUSES) status?: JobOrderStatus;
  @IsOptional() @IsIn(HOLD_REASONS) holdReason?: HoldReason;
  @IsOptional() @IsIn(JOB_ORDER_TYPES) type?: JobOrderType;
  @IsOptional() @IsUUID() customerId?: string;
  /** Keyset cursor: the last id of the previous page (ids are time-ordered UUID v7). */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
