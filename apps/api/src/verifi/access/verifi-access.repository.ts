import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { VerifiUser } from '../ports/current-user.port.js';

export interface AccessibleJob {
  id: string;
  tenantId: string;
  jobOrderId: string;
}

const select = { id: true, tenantId: true, jobOrderId: true } as const;

/** Every lookup is scoped through verifi_jobs.tenant_id; child rows are never found by id alone (0013). */
@Injectable()
export class VerifiAccessRepository {
  constructor(private readonly prisma: PrismaService) {}

  job(user: VerifiUser, id: string): Promise<AccessibleJob | null> {
    return this.prisma.verifiJob.findFirst({ where: { id, ...tenant(user) }, select });
  }

  jobOfPhoto(user: VerifiUser, photoId: string): Promise<AccessibleJob | null> {
    return this.prisma.verifiJob.findFirst({ where: { ...tenant(user), photos: { some: { id: photoId } } }, select });
  }

  jobOfSar(user: VerifiUser, sarId: string): Promise<AccessibleJob | null> {
    return this.prisma.verifiJob.findFirst({ where: { ...tenant(user), jobOrder: { sar: { id: sarId } } }, select });
  }
}

// A Super Administrator has no tenant and works across all of them.
const tenant = (user: VerifiUser) => (user.tenantId ? { tenantId: user.tenantId } : {});
