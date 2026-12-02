/// <reference types="multer" />
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { FilesService } from '../files/files.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateContactAttemptDto, UpsertModemPullOutDto } from './job-order-records.dto.js';
import { JobOrdersService } from './job-orders.service.js';

const PERSON = { select: { id: true, firstName: true, lastName: true } } as const;

/** Records that hang off one job order. Every method first loads the JO in the caller's scope (404 otherwise). */
@Injectable()
export class JobOrderRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobOrders: JobOrdersService,
    private readonly files: FilesService,
  ) {}

  async dispatches(user: AuthUser, id: string) {
    await this.jobOrders.get(user, id);
    return this.prisma.jobOrderDispatch.findMany({
      where: { jobOrderId: id },
      orderBy: { id: 'asc' },
      include: {
        // stockLocationId: where the materials of this attempt are drawn from by default.
        crew: { select: { id: true, name: true, stockLocationId: true } },
        leader: PERSON,
        driver: PERSON,
        members: { include: { user: PERSON } },
        remarkClassifications: { include: { classification: { select: { id: true, name: true, parentId: true } } } },
      },
    });
  }

  async contactAttempts(user: AuthUser, id: string) {
    await this.jobOrders.get(user, id);
    return this.prisma.jobOrderContactAttempt.findMany({
      where: { jobOrderId: id },
      orderBy: { startedAt: 'asc' },
      include: { createdBy: PERSON },
    });
  }

  /** The caller is the author; legacy took it from the request body (CRM D9). */
  async addContactAttempt(user: AuthUser, id: string, dto: CreateContactAttemptDto) {
    const jo = await this.jobOrders.get(user, id);
    if (dto.endedAt && dto.endedAt < dto.startedAt) throw new BadRequestException('endedAt cannot be earlier than startedAt');
    return this.prisma.jobOrderContactAttempt.create({ data: { ...dto, tenantId: jo.tenantId, jobOrderId: id, createdById: user.id } });
  }

  async attach(user: AuthUser, id: string, upload: Express.Multer.File | undefined) {
    const jo = await this.jobOrders.get(user, id);
    return this.files.store(user, { type: 'JOB_ORDER', id, tenantId: jo.tenantId }, 'JO_EVIDENCE', upload);
  }

  async attachments(user: AuthUser, id: string) {
    await this.jobOrders.get(user, id);
    return this.files.list('JOB_ORDER', id);
  }

  async attachment(user: AuthUser, id: string, fileId: string) {
    await this.jobOrders.get(user, id);
    return this.files.download('JOB_ORDER', id, fileId);
  }

  async removeAttachment(user: AuthUser, id: string, fileId: string) {
    await this.jobOrders.get(user, id);
    await this.files.remove(user, 'JOB_ORDER', id, fileId);
  }

  async modemPullOut(user: AuthUser, id: string) {
    await this.jobOrders.get(user, id);
    return this.prisma.modemPullOut.findUnique({ where: { jobOrderId: id } });
  }

  async saveModemPullOut(user: AuthUser, id: string, dto: UpsertModemPullOutDto) {
    const jo = await this.jobOrders.get(user, id);
    if (jo.type !== 'MODEM_PULL_OUT') throw new ConflictException('Only a MODEM_PULL_OUT job order has a pull-out record');
    const existing = await this.prisma.modemPullOut.findUnique({ where: { jobOrderId: id } });
    if (existing?.serialId && dto.serialNumber !== undefined) {
      throw new ConflictException('The unit was received in the warehouse; its serial comes from that record');
    }
    return this.prisma.modemPullOut.upsert({
      where: { jobOrderId: id },
      create: { ...dto, tenantId: jo.tenantId, jobOrderId: id, createdById: user.id, updatedById: user.id },
      update: { ...dto, updatedById: user.id },
    });
  }
}
