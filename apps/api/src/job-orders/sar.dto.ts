import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { SarMaterialInput } from '@nexus/shared';
import { SAR_SIGNATURE_MAX_LENGTH } from './sar-signature.js';

const MAX_QUANTITY = 99_999_999.99;
const DECIMAL = { maxDecimalPlaces: 2 };

class SarMaterialDto implements SarMaterialInput {
  @IsUUID() materialId!: string;
  @IsNumber(DECIMAL) @Min(0.01) @Max(MAX_QUANTITY) quantity!: number;
  @IsOptional() @IsString() @MaxLength(255) newSerial?: string;
  @IsOptional() @IsBoolean() modem?: boolean;
  @IsOptional() @IsUUID() oldMaterialId?: string;
  @IsOptional() @IsString() @MaxLength(255) oldSerial?: string;
  @IsOptional() @IsString() @MaxLength(255) reelNumber?: string;
  @IsOptional()
  @IsNumber(DECIMAL)
  @Min(0)
  @Max(MAX_QUANTITY)
  startMeter?: number;
  @IsOptional() @IsNumber(DECIMAL) @Min(0) @Max(MAX_QUANTITY) endMeter?: number;
}

export class SubmitSarDto {
  @IsInt() @Min(0) @Max(2_147_483_646) expectedRevision!: number;
  @IsObject() fields!: Record<string, unknown>;
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => SarMaterialDto)
  materials!: SarMaterialDto[];
  @IsString() @MaxLength(SAR_SIGNATURE_MAX_LENGTH) engineerSignature!: string;
  @IsString() @MaxLength(SAR_SIGNATURE_MAX_LENGTH) customerSignature!: string;
}

export class SarMaterialQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}
