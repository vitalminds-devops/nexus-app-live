import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { verifiRole } from '../access/verifi-roles.js';
import type { CurrentUserPort, VerifiUser } from '../ports/current-user.port.js';

@Injectable()
export class CrmCurrentUserAdapter implements CurrentUserPort {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(userId: string): Promise<VerifiUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, tenantId: true, role: true, firstName: true, lastName: true, isActive: true, deletedAt: true },
    });
    const role = user && verifiRole(user.role);
    if (!user || !role || !user.isActive || user.deletedAt) return null;
    return {
      id: user.id,
      tenantId: user.tenantId,
      name: `${user.firstName} ${user.lastName}`.trim(),
      role,
      technicianId: role === 'TECHNICIAN' ? user.id : null,
    };
  }
}
