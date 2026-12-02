import { DECLARATION_CATEGORIES, type DeclarationCategory } from '@nexus/shared';
import { plainToInstance, Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator';

export class DeclarationItemDto {
  @IsUUID() toolId!: string;
  @IsOptional() @IsInt() @Min(0) good?: number;
  @IsOptional() @IsInt() @Min(0) defective?: number;
  @IsOptional() @IsInt() @Min(0) missing?: number;
  @IsOptional() @IsInt() @Min(0) returned?: number;
}

/** Sent as multipart with the files, so `items` arrives as a JSON string. */
export class CreateDeclarationDto {
  @IsIn(DECLARATION_CATEGORIES) category!: DeclarationCategory;
  @IsOptional() @IsString() @MaxLength(2000) remarks?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) issueDate?: string;
  // Instances, not plain objects, or the nested rules would not run.
  @Transform(({ value }) => {
    try {
      const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
      return Array.isArray(parsed) ? plainToInstance(DeclarationItemDto, parsed) : parsed;
    } catch {
      return value;
    }
  })
  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  items!: DeclarationItemDto[];
}

export class ListDeclarationsQuery {
  @IsOptional() @IsUUID() technicianId?: string;
  /** SUPER_ADMIN only: the tenant to list; ignored for everyone else. */
  @IsOptional() @IsUUID() tenantId?: string;
  /** Keyset cursor: the last id of the previous page (ids are time-ordered UUID v7). */
  @IsOptional() @IsUUID() after?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number;
}

export class TechniciansQuery {
  /** SUPER_ADMIN only: the tenant to list; ignored for everyone else. */
  @IsOptional() @IsUUID() tenantId?: string;
}
