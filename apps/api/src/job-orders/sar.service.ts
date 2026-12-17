import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  SAR_OPTIONS,
  SAR_WRITE_STATUSES,
  type SarFields,
  type SarMaterialSnapshot,
  type SarReport,
  type SarView,
} from '@nexus/shared';
import { createHash, randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { tenantWhere } from '../common/tenant-scope.js';
import { FilesService, type FileOwner } from '../files/files.service.js';
import type {
  FileKind,
  JobOrderStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assignedDispatch } from './dispatches.js';
import { businessDay, nextNumber } from './numbers.js';
import {
  previousSarCatalog,
  resolveSarMaterials,
  SAR_MATERIAL_SELECT,
  sarMaterialOption,
} from './sar-materials.js';
import { renderSarPdf } from './sar-pdf.js';
import { decodeSarSignature } from './sar-signature.js';
import { validateSarFields } from './sar-validation.js';
import type { SubmitSarDto } from './sar.dto.js';

const PERSON = {
  select: { id: true, firstName: true, lastName: true },
} as const;
const WRITE_STATUSES: readonly JobOrderStatus[] = SAR_WRITE_STATUSES;
const REVISION = { orderBy: { revision: 'desc' }, take: 1 } as const;

function reportView(
  number: string,
  row: {
    revision: number;
    submittedAt: Date;
    fields: Prisma.JsonValue;
    materials: Prisma.JsonValue;
  },
): SarReport {
  return {
    number,
    revision: row.revision,
    submittedAt: row.submittedAt.toISOString(),
    fields: row.fields as SarFields,
    materials: row.materials as unknown as SarMaterialSnapshot[],
  };
}

@Injectable()
export class SarService {
  private readonly logger = new Logger(SarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async get(user: AuthUser, id: string): Promise<SarView> {
    const { job, dispatch, day } = await this.scope(
      this.prisma,
      user,
      id,
      new Date(),
    );
    const revision = job.sar?.revisions[0];
    return {
      report: job.sar && revision ? reportView(job.sar.number, revision) : null,
      canSubmit: !!dispatch && WRITE_STATUSES.includes(job.status),
      defaults:
        dispatch && WRITE_STATUSES.includes(job.status)
          ? this.defaults(job, dispatch, user.id, day)
          : {},
    };
  }

  async materials(user: AuthUser, id: string, q: string) {
    const { job, dispatch } = await this.scope(
      this.prisma,
      user,
      id,
      new Date(),
    );
    if (!dispatch || !WRITE_STATUSES.includes(job.status))
      throw new ConflictException(
        'This job order is unavailable for SAR submission.',
      );
    const query = q.trim();
    const previous = job.sar?.revisions[0];
    const catalog = previousSarCatalog(
      previous ? (previous.materials as unknown as SarMaterialSnapshot[]) : [],
    );
    return (
      await this.prisma.material.findMany({
        where: {
          tenantId: job.tenantId,
          isActive: true,
          OR: [
            { code: { contains: query } },
            { description: { contains: query, mode: 'insensitive' } },
          ],
        },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        take: 20,
        select: SAR_MATERIAL_SELECT,
      })
    ).map((row) => sarMaterialOption(row, catalog));
  }

  async pdf(user: AuthUser, id: string) {
    const { job } = await this.scope(this.prisma, user, id, new Date());
    const revision = job.sar?.revisions[0];
    if (!revision || !job.sar) throw new NotFoundException();
    return this.files.download(
      'SERVICE_ACCEPTANCE_REPORT',
      job.sar.id,
      revision.pdfFileId,
    );
  }

  async submit(
    user: AuthUser,
    id: string,
    dto: SubmitSarDto,
  ): Promise<SarReport> {
    const { job, dispatch } = await this.scope(
      this.prisma,
      user,
      id,
      new Date(),
    );
    if (!dispatch || !WRITE_STATUSES.includes(job.status))
      throw new ConflictException(
        'This job order is unavailable for SAR submission.',
      );
    const fields = validateSarFields(dto.fields);
    const engineerSignature = this.signature(
      dto.engineerSignature,
      'engineerSignature',
      'Engineer',
    );
    const customerSignature = this.signature(
      dto.customerSignature,
      'customerSignature',
      'Customer',
    );
    const storedIds: string[] = [];
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Dispatch updates and field transitions lock this row before changing the assignment.
          await tx.$queryRaw`SELECT id FROM job_orders WHERE id = ${id}::uuid AND tenant_id = ${job.tenantId}::uuid FOR UPDATE`;
          const submittedAt = new Date();
          const current = await this.scope(tx, user, id, submittedAt);
          if (!current.dispatch || !WRITE_STATUSES.includes(current.job.status))
            throw new ConflictException(
              'This job order is unavailable for SAR submission.',
            );
          const existing = current.job.sar;
          const previous = existing?.revisions[0];
          if ((previous?.revision ?? 0) !== dto.expectedRevision)
            throw new ConflictException(
              'The SAR changed. Reload the report before correcting it.',
            );
          if (existing)
            await this.requireFreshSignatures(
              tx,
              existing.id,
              engineerSignature,
              customerSignature,
            );
          const materials = await resolveSarMaterials(
            tx,
            job.tenantId,
            current.job.type,
            dto.materials,
            previous
              ? (previous.materials as unknown as SarMaterialSnapshot[])
              : [],
          );
          const report =
            existing ??
            (await tx.serviceAcceptanceReport.create({
              data: {
                tenantId: job.tenantId,
                jobOrderId: id,
                number: await nextNumber(tx, job.tenantId, 'SAR', current.day),
              },
            }));
          const pdf = await renderSarPdf({
            number: report.number,
            jobOrderNumber: current.job.joNumber,
            tenantName: current.job.tenant.name,
            fields,
            materials,
            engineerSignature,
            customerSignature,
          });
          const owner: FileOwner = {
            type: 'SERVICE_ACCEPTANCE_REPORT',
            tenantId: job.tenantId,
            id: report.id,
          };
          const store = async (kind: FileKind, name: string, bytes: Buffer) => {
            const fileId = randomUUIDv7();
            storedIds.push(fileId);
            return (
              await this.files.storeBytes(
                tx,
                user,
                owner,
                kind,
                fileId,
                name,
                bytes,
              )
            ).id;
          };
          const engineerSignatureFileId = await store(
            'SAR_ENGINEER_SIGNATURE',
            'engineer-signature.png',
            engineerSignature,
          );
          const customerSignatureFileId = await store(
            'SAR_CUSTOMER_SIGNATURE',
            'customer-signature.png',
            customerSignature,
          );
          const pdfFileId = await store('SAR_PDF', `${report.number}.pdf`, pdf);
          const saved = await tx.serviceAcceptanceReportRevision.create({
            data: {
              reportId: report.id,
              revision: dto.expectedRevision + 1,
              dispatchId: current.dispatch.id,
              submittedById: user.id,
              submittedAt,
              fields,
              materials: materials as unknown as Prisma.InputJsonValue,
              engineerSignatureFileId,
              customerSignatureFileId,
              pdfFileId,
            },
          });
          // VeriFi takes a share lock on this row using a serializable snapshot.
          // Advance the row version so a snapshot from before this save must retry.
          await tx.$executeRaw`UPDATE job_orders SET updated_at = updated_at WHERE id = ${id}::uuid AND tenant_id = ${job.tenantId}::uuid`;
          return reportView(report.number, saved);
        },
        { timeout: 20_000 },
      );
    } catch (error) {
      await this.files
        .discardUnpublished(job.tenantId, storedIds)
        .catch(() =>
          this.logger.warn('Unable to discard unpublished SAR files'),
        );
      throw error;
    }
  }

  private async requireFreshSignatures(
    tx: Prisma.TransactionClient,
    reportId: string,
    engineer: Buffer,
    customer: Buffer,
  ) {
    const digests = [engineer, customer].map((bytes) =>
      createHash('sha256').update(bytes).digest('hex'),
    );
    const match = await tx.serviceAcceptanceReportRevision.findFirst({
      where: {
        reportId,
        OR: [
          { engineerSignature: { sha256: { in: digests } } },
          { customerSignature: { sha256: { in: digests } } },
        ],
      },
      select: {
        engineerSignature: { select: { sha256: true } },
        customerSignature: { select: { sha256: true } },
      },
    });
    if (!match) return;
    const used = [
      match.engineerSignature.sha256,
      match.customerSignature.sha256,
    ];
    const fields: Record<string, string> = {};
    if (used.includes(digests[0]))
      fields.engineerSignature = 'Draw a fresh engineer signature.';
    if (used.includes(digests[1]))
      fields.customerSignature = 'Draw a fresh customer signature.';
    throw new BadRequestException({
      message: 'Corrections require fresh signatures.',
      fields,
    });
  }

  private async scope(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    now: Date,
  ) {
    const job = await tx.jobOrder.findFirst({
      where: { id, ...tenantWhere(user), deletedAt: null },
      include: {
        tenant: { select: { name: true, timezone: true } },
        customer: {
          select: {
            firstName: true,
            lastName: true,
            street: true,
            barangay: true,
            city: true,
            province: true,
          },
        },
        plan: { select: { name: true, family: true } },
        sar: { include: { revisions: REVISION } },
      },
    });
    if (!job) throw new NotFoundException();
    const day = businessDay(now, job.tenant.timezone);
    if (user.role !== 'TECHNICIAN') return { job, day, dispatch: null };
    const latest = await tx.jobOrderDispatch.findFirst({
      where: {
        jobOrderId: id,
        tenantId: job.tenantId,
        ...(job.status === 'DISPATCHED' ? { statusAtEnd: null } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (!latest) throw new NotFoundException();
    const dispatch = await tx.jobOrderDispatch.findFirst({
      where: {
        id: latest.id,
        dispatchDate: new Date(day),
        ...assignedDispatch(user.id),
      },
      include: { leader: PERSON, members: { include: { user: PERSON } } },
    });
    if (!dispatch) throw new NotFoundException();
    return { job, day, dispatch };
  }

  private defaults(
    job: Awaited<ReturnType<SarService['scope']>>['job'],
    dispatch: NonNullable<Awaited<ReturnType<SarService['scope']>>['dispatch']>,
    actorId: string,
    day: string,
  ): Partial<SarFields> {
    const description =
      job.type === 'ACTIVATION'
        ? 'New Installation'
        : job.type === 'REPAIR'
          ? 'Repair'
          : job.type === 'SITE_TRANSFER' || job.type === 'RELOCATION'
            ? 'Service Transfer'
            : job.type === 'MODEM_PULL_OUT'
              ? 'Modem Pull-out'
              : 'Others';
    const plan = [job.plan?.name, job.plan?.family]
      .join(' ')
      .toLowerCase()
      .replaceAll(' ', '');
    const serviceType = SAR_OPTIONS.service_type?.find((option) =>
      plan.includes(option.toLowerCase().replaceAll(' ', '')),
    );
    const people = [
      dispatch.leader,
      ...dispatch.members.map(({ user }) => user),
    ].filter((person) => person !== null);
    const names = new Map(
      people.map((person) => [
        person.id,
        `${person.firstName} ${person.lastName}`,
      ]),
    );
    return {
      description,
      address_from:
        [
          job.serviceStreet,
          job.serviceBarangay,
          job.serviceCity,
          job.serviceProvince,
        ]
          .filter(Boolean)
          .join(', ') ||
        [
          job.customer.street,
          job.customer.barangay,
          job.customer.city,
          job.customer.province,
        ]
          .filter(Boolean)
          .join(', '),
      service_type: serviceType ?? '',
      completion_date: job.completedAt
        ? businessDay(job.completedAt, job.tenant.timezone)
        : day,
      field_engineers_name: [...names.values()].join(' / '),
      service_provider_name: job.tenant.name,
      location_area: job.serviceProvince || job.customer.province || '',
      assigned_engineer_name: names.get(actorId) ?? '',
      client_name: `${job.customer.firstName} ${job.customer.lastName}`,
      client_date_signed: day,
      port_number: job.napPortNumber?.toString() ?? '',
    };
  }

  private signature(value: string, key: string, label: string) {
    try {
      return decodeSarSignature(value);
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      throw new BadRequestException({
        message: `${label} signature is required and must contain visible ink.`,
        fields: { [key]: 'Draw a signature.' },
      });
    }
  }
}
