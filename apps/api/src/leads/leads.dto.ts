import { LEAD_STATUSES, type LeadStatus } from '@nexus/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsDefined, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import { OmitOnly } from '../common/validation.js';
import { CreateCustomerDto } from '../customers/customers.dto.js';
import { PSGC_CODE } from '../locations/locations.dto.js';

class LeadFieldsDto {
  // Sales owner. Forced to the caller for SALES_AGENT.
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsUUID() externalAgentId?: string | null;
  @IsOptional() @IsUUID() existingIspId?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
}

export class UpdateLeadDto extends LeadFieldsDto {
  @OmitOnly() @IsIn(LEAD_STATUSES) status?: LeadStatus;
}

export class NewLeadFieldsDto extends LeadFieldsDto {
  @IsIn(LEAD_STATUSES) status!: LeadStatus;
}

export class CreateLeadDto extends NewLeadFieldsDto {
  @IsUUID() customerId!: string;
}

export class CreateProspectLeadDto {
  @IsUUID('4') submissionId!: string;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => CreateCustomerDto) customer!: CreateCustomerDto;
  @IsDefined() @IsObject() @ValidateNested() @Type(() => NewLeadFieldsDto) lead!: NewLeadFieldsDto;
}

export class ProspectRecoveryQuery {
  @IsOptional() @IsUUID() tenantId?: string;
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
