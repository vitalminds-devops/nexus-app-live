import {
  CALL_STATUSES,
  COMMUNICATION_STATUSES,
  INQUIRY_TYPES,
  OUTBOUND_CALL_TYPES,
  SERVICE_TYPES,
  SURVEY_TYPES,
  type CallStatus,
  type CommunicationStatus,
  type InquiryType,
  type OutboundCallType,
  type ServiceType,
  type SurveyType,
} from '@nexus/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { OmitOnly } from '../common/validation.js';
import { JobOrderFieldsDto } from '../job-orders/job-orders.dto.js';

export class UpdateCommunicationLogDto {
  @OmitOnly() @IsUUID() channelId?: string;
  @OmitOnly() @IsIn(SERVICE_TYPES) serviceType?: ServiceType;
  @OmitOnly() @IsUUID() concernId?: string;
  @IsOptional() @IsUUID() actionId?: string | null;
  @OmitOnly() @IsIn(COMMUNICATION_STATUSES) status?: CommunicationStatus;
  @OmitOnly() @Type(() => Date) @IsDate() startedAt?: Date;
  @IsOptional() @Type(() => Date) @IsDate() endedAt?: Date | null;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
  /** Required when the log becomes FOR_JO; rejected otherwise. */
  @IsOptional() @ValidateNested() @Type(() => JobOrderFieldsDto) jobOrder?: JobOrderFieldsDto;
}

export class CreateCommunicationLogDto extends UpdateCommunicationLogDto {
  @IsUUID() customerId!: string;
  @IsUUID() declare channelId: string;
  @IsIn(SERVICE_TYPES) declare serviceType: ServiceType;
  @IsUUID() declare concernId: string;
  @IsIn(COMMUNICATION_STATUSES) declare status: CommunicationStatus;
  @Type(() => Date) @IsDate() declare startedAt: Date;
}

export class CreateOutboundCallDto {
  @IsUUID() customerId!: string;
  @IsIn(OUTBOUND_CALL_TYPES) callType!: OutboundCallType;
  @IsIn(CALL_STATUSES) callStatus!: CallStatus;
  @Type(() => Date) @IsDate() calledAt!: Date;
  @IsOptional() @Type(() => Date) @IsDate() endedAt?: Date;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
}

export class CreateSurveyCallDto {
  @IsUUID() jobOrderId!: string;
  @IsIn(SURVEY_TYPES) type!: SurveyType;
  @IsIn(CALL_STATUSES) callStatus!: CallStatus;
  @Type(() => Date) @IsDate() calledAt!: Date;
  @IsOptional() @Type(() => Date) @IsDate() endedAt?: Date;
  /** Nine 1–5 ratings, required when CONTACTED and rejected otherwise. */
  @OmitOnly() @IsInt({ each: true }) @Min(1, { each: true }) @Max(5, { each: true }) @ArrayMaxSize(9) ratings?: number[];
  @IsOptional() @IsString() @MaxLength(2000) clientRemarks?: string;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
}

export class EligibleSurveyQuery {
  @IsIn(SURVEY_TYPES) type!: SurveyType;
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}

export class CreateCxLogDto {
  @IsUUID() customerId!: string;
  @IsUUID() categoryId!: string;
  @IsOptional() @IsIn(SURVEY_TYPES) surveyType?: SurveyType;
  @Type(() => Date) @IsDate() occurredAt!: Date;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
}

export class CreateInquiryDto {
  @IsIn(INQUIRY_TYPES) type!: InquiryType;
  /** CLIENT only. */
  @IsOptional() @IsUUID() customerId?: string;
  /** NON_CLIENT only. */
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsString() @MinLength(1) @MaxLength(2000) concern!: string;
  @Type(() => Date) @IsDate() occurredAt!: Date;
}

/** Keyset paging shared by the log lists: newest first. */
export class ListLogsQuery {
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @IsIn(COMMUNICATION_STATUSES) status?: CommunicationStatus;
  /** The last id of the previous page (ids are time-ordered UUID v7). */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}
