import { contrastWithWhite, MIN_BRAND_CONTRAST } from '@nexus/shared';
import { IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength, Validate, ValidatorConstraint } from 'class-validator';
import { OmitOnly } from '../common/validation.js';

const TIMEZONES = new Set(Intl.supportedValuesOf('timeZone'));

@ValidatorConstraint()
class IsTimeZone {
  validate(v: unknown) {
    return typeof v === 'string' && (v === 'UTC' || TIMEZONES.has(v));
  }
  defaultMessage() {
    return 'timezone must be an IANA time zone';
  }
}

@ValidatorConstraint()
class IsReadableBrand {
  validate(v: unknown) {
    return typeof v !== 'string' || contrastWithWhite(v) >= MIN_BRAND_CONTRAST;
  }
  defaultMessage() {
    return `primaryColor must reach ${MIN_BRAND_CONTRAST}:1 contrast with white text`;
  }
}

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateTenantDto {
  @OmitOnly() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(200) legalName?: string | null;
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) @Validate(IsReadableBrand) primaryColor?: string | null;
  @OmitOnly() @Validate(IsTimeZone) timezone?: string;
  @OmitOnly() @IsArray() @IsString({ each: true }) serviceArea?: string[];
  @IsOptional() @Matches(HH_MM) leadWindowStart?: string | null;
  @IsOptional() @Matches(HH_MM) leadWindowEnd?: string | null;
  // SUPER_ADMIN only (checked in the service).
  @OmitOnly() @IsBoolean() isActive?: boolean;
}

export class CreateTenantDto extends UpdateTenantDto {
  @Matches(/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/, { message: 'slug must be lowercase letters, digits and dashes' })
  slug!: string;

  @IsString() @MinLength(1) @MaxLength(200) declare name: string;
}
