import { LEAD_STATUSES, type LeadStatus } from '@nexus/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { OmitOnly } from '../common/validation.js';
import { PSGC_CODE } from '../locations/locations.dto.js';

export class UpdateLeadDto {
  @OmitOnly() @IsIn(LEAD_STATUSES) status?: LeadStatus;
  // Sales owner. Forced to the caller for SALES_AGENT.
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsUUID() externalAgentId?: string | null;
  @IsOptional() @IsUUID() existingIspId?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
}

export class CreateLeadDto extends UpdateLeadDto {
  @IsUUID() customerId!: string;
  @IsIn(LEAD_STATUSES) declare status: LeadStatus;
}

/** The job order fields a close deal adds to the lead (0002: (new) → FOR_VERIFICATION). */
export class CloseDealDto {
  @IsUUID() planId!: string;
  @IsString() @MaxLength(100) installationType!: string;
  @IsUUID() salesSourceId!: string;
  @Type(() => Date) @IsDate() closedDealAt!: Date;
  @IsOptional() @IsBoolean() isComplementary?: boolean;
  @IsOptional() @Type(() => Date) @IsDate() installationSchedule?: Date;
  @IsOptional() @Matches(PSGC_CODE) serviceProvinceCode?: string;
  @IsOptional() @Matches(PSGC_CODE) serviceCityCode?: string;
  @IsOptional() @Matches(PSGC_CODE) serviceBarangayCode?: string;
  @IsOptional() @IsString() @MaxLength(300) serviceStreet?: string;
}

export class ListLeadsQuery {
  @IsOptional() @IsIn(LEAD_STATUSES) status?: LeadStatus;
  @IsOptional() @IsUUID() customerId?: string;
  /** true = only leads closed into a job order, false = only open ones. */
  @IsOptional() @Type(() => String) @IsIn(['true', 'false']) closed?: 'true' | 'false';
  /** Keyset cursor: the last id of the previous page (ids are time-ordered UUID v7). */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
