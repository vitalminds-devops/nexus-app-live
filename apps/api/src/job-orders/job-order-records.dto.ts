import { CALL_STATUSES, type CallStatus } from '@nexus/shared';
import { Type } from 'class-transformer';
import { IsDate, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateContactAttemptDto {
  @IsIn(CALL_STATUSES) callStatus!: CallStatus;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
  @Type(() => Date) @IsDate() startedAt!: Date;
  @IsOptional() @Type(() => Date) @IsDate() endedAt?: Date;
}

export class UpsertModemPullOutDto {
  @IsOptional() @IsString() @MaxLength(100) serialNumber?: string | null;
  @IsOptional() @IsString() @MaxLength(100) modemCondition?: string | null;
  @IsOptional() @Type(() => Date) @IsDate() visitedAt?: Date | null;
  @IsOptional() @IsString() @MaxLength(2000) specialInstruction?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string | null;
}
