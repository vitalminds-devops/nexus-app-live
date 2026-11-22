import { IsOptional, Matches } from 'class-validator';

export const PSGC_CODE = /^\d{10}$/;

export class ListLocationsQuery {
  @IsOptional() @Matches(PSGC_CODE) parent?: string;
}
