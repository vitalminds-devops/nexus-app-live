import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, Matches } from 'class-validator';

export const PSGC_CODE = /^\d{10}$/;

export class ListLocationsQuery {
  @IsOptional() @Matches(PSGC_CODE) parent?: string;
  /** Every province, not only the caller's service area: for editing the service area itself. */
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() all?: boolean;
}
