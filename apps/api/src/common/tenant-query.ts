import { IsOptional, IsUUID } from 'class-validator';

/** Query of the summary endpoints: SUPER_ADMIN may narrow to one tenant (ignored for everyone else). */
export class TenantQuery {
  @IsOptional() @IsUUID() tenantId?: string;
}
