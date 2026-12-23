import {
  KYC_KINDS,
  LOCATION_TYPES,
  LOG_OPTION_KINDS,
  MATERIAL_KINDS,
  ROLES,
  SALES_STEPS,
  type KycKind,
  type LocationType,
  type LogOptionKind,
  type MaterialKind,
  type Role,
  type SalesStep,
} from '@nexus/shared';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { OmitOnly } from '../common/validation.js';

// Updates take the same fields as creates, all optional. tenantId is SUPER_ADMIN only on create (0004).

export class UpdatePlanDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) family?: string;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @OmitOnly() @IsInt() @Min(0) points?: number;
  // VeriFi speed tests are checked against it (0013 § 12); null = not recorded.
  @IsOptional() @IsInt() @Min(1) @Max(100_000) downloadMbps?: number | null;
  @OmitOnly() @IsIn(KYC_KINDS, { each: true }) @ArrayUnique() requiredKycKinds?: KycKind[];
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreatePlanDto extends UpdatePlanDto {
  @IsString() @MinLength(1) @MaxLength(100) declare family: string;
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateSalesSourceDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @OmitOnly() @IsIn(ROLES, { each: true }) @ArrayUnique() roles?: Role[];
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateSalesSourceDto extends UpdateSalesSourceDto {
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

/** ISP providers and sales teams: a name and an active flag. */
export class UpdateNamedDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateNamedDto extends UpdateNamedDto {
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateExternalAgentDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) firstName?: string;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) lastName?: string;
  @IsOptional() @IsIn(SALES_STEPS) salesStep?: SalesStep | null;
  @IsOptional() @IsUUID() salesTeamId?: string | null;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateExternalAgentDto extends UpdateExternalAgentDto {
  @IsString() @MinLength(1) @MaxLength(100) declare firstName: string;
  @IsString() @MinLength(1) @MaxLength(100) declare lastName: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class ListReferenceQuery {
  @IsOptional() @IsUUID() tenantId?: string;
  /** Inactive rows are hidden unless asked for (pickers show active ones only). */
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() includeInactive?: boolean;
}

export class UpdateRemarkClassificationDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateRemarkClassificationDto extends UpdateRemarkClassificationDto {
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  // Set = a sub-classification of that classification. Fixed at creation.
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateStockLocationDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @OmitOnly() @IsIn(LOCATION_TYPES) type?: LocationType;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateStockLocationDto extends UpdateStockLocationDto {
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsIn(LOCATION_TYPES) declare type: LocationType;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateMaterialDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(50) code?: string;
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(300) description?: string;
  @OmitOnly() @IsUUID() unitId?: string;
  @IsOptional() @IsUUID() categoryId?: string | null;
  @IsOptional() @IsNumberString({ no_symbols: false }) @MaxLength(15) unitPrice?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(999_999_999) reorderLevel?: number | null;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateMaterialDto extends UpdateMaterialDto {
  @IsString() @MinLength(1) @MaxLength(50) declare code: string;
  @IsString() @MinLength(1) @MaxLength(300) declare description: string;
  @IsUUID() declare unitId: string;
  // Fixed at creation: how stock of it is counted (0008).
  @IsIn(MATERIAL_KINDS) kind!: MaterialKind;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateToolDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @OmitOnly() @IsInt() @Min(0) totalQty?: number;
  @OmitOnly() @IsInt() @Min(0) availableQty?: number;
  @OmitOnly() @IsInt() @Min(0) defectiveQty?: number;
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateToolDto extends UpdateToolDto {
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsOptional() @IsUUID() tenantId?: string;
}

export class UpdateLogOptionDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  /** ACTION only: choosing it requires status FOR_JO (legacy Ticket Creation). */
  @OmitOnly() @IsBoolean() forcesJobOrder?: boolean;
  /** PAYMENT_TYPE only: payments of this type need a bank. */
  @OmitOnly() @IsBoolean() requiresBank?: boolean;
  /** CONCERN only: ACTIONs allowed per service type; empty = any (WORKFLOWS § 3.1). */
  @OmitOnly() @IsUUID(undefined, { each: true }) @ArrayUnique() @ArrayMaxSize(50) technicalActionIds?: string[];
  @OmitOnly() @IsUUID(undefined, { each: true }) @ArrayUnique() @ArrayMaxSize(50) nonTechnicalActionIds?: string[];
  @OmitOnly() @IsBoolean() isActive?: boolean;
}
export class CreateLogOptionDto extends UpdateLogOptionDto {
  @IsIn(LOG_OPTION_KINDS) kind!: LogOptionKind;
  @IsString() @MinLength(1) @MaxLength(100) declare name: string;
  @IsOptional() @IsUUID() tenantId?: string;
}
