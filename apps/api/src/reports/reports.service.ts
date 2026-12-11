import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantList, tenantWhere } from '../common/tenant-scope.js';
import { FilesService } from '../files/files.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { readScope } from './access.js';
import { REPORTS, REPORT_TYPES, type ReportType } from './definitions.js';
import type { CreateReportDto, CreateTargetDto, ListTargetsQuery, UpdateTargetDto } from './reports.dto.js';

/** Longest range one report may cover; keeps a single workbook to a size the worker can hold in memory. */
const MAX_DAYS = 366;
const dayMs = 86_400_000;

/** Reports (CRM F23, Inventory F19) and activation targets (CRM F24). Workbooks are built by ReportsWorker. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  /** The report types the caller may run: R on the report's module, and own-scope roles only where it narrows (0003). */
  async types(user: AuthUser) {
    const scopes = await Promise.all(REPORT_TYPES.map((t) => this.allowed(user, t)));
    return REPORT_TYPES.filter((_, i) => scopes[i] !== null).map((type) => {
      const { title, module, range } = REPORTS[type];
      return { type, title, module, range };
    });
  }

  async create(user: AuthUser, dto: CreateReportDto) {
    const scope = await this.allowed(user, dto.type);
    if (scope === null) throw new ForbiddenException();
    const def = REPORTS[dto.type];
    let params: { from?: string; to?: string; agentId?: string } = {};
    if (def.range) {
      if (!dto.from || !dto.to) throw new BadRequestException('from and to are required');
      const days = (Date.parse(dto.to) - Date.parse(dto.from)) / dayMs + 1;
      if (!(days >= 1)) throw new BadRequestException('to must not be before from');
      if (days > MAX_DAYS) throw new BadRequestException(`At most ${MAX_DAYS} days per report`);
      params = { from: dto.from, to: dto.to };
    }
    if (scope === 'own') params.agentId = user.id;
    return this.prisma.reportJob.create({
      data: { tenantId: tenantForCreate(user, dto.tenantId), type: dto.type, params, createdById: user.id },
    });
  }

  /** The caller's own requests, newest first. Report contents can be sensitive, so they are not shared by default. */
  list(user: AuthUser, tenantId?: string) {
    return this.prisma.reportJob.findMany({
      where: { createdById: user.id, ...tenantList(user, tenantId) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
  }

  async get(user: AuthUser, id: string) {
    const job = await this.prisma.reportJob.findFirst({ where: { id, createdById: user.id, ...tenantWhere(user) } });
    if (!job) throw new NotFoundException();
    return job;
  }

  async file(user: AuthUser, id: string) {
    const job = await this.get(user, id);
    if (job.status !== 'DONE' || !job.fileId) throw new ConflictException(`The report is ${job.status.toLowerCase()}`);
    // Permissions are rechecked: a role change or restriction since the request applies to the download too.
    const scope = await this.allowed(user, job.type as ReportType);
    const params = job.params as { agentId?: string };
    if (scope === null || (scope === 'own' && params.agentId !== user.id)) throw new ForbiddenException();
    return this.files.download('REPORT', job.id, job.fileId);
  }

  private async allowed(user: AuthUser, type: ReportType) {
    const def = REPORTS[type];
    const scope = await readScope(this.prisma, user, def.module);
    return scope === 'own' && !def.ownable ? null : scope;
  }

  // ---- Activation targets (CRM F24) ----

  listTargets(user: AuthUser, q: ListTargetsQuery) {
    return this.prisma.activationTarget.findMany({
      where: {
        AND: [user.role === 'SUPER_ADMIN' && q.tenantId ? { tenantId: q.tenantId } : tenantWhere(user)],
        month: { gte: new Date(Date.UTC(q.year, 0, 1)), lt: new Date(Date.UTC(q.year + 1, 0, 1)) },
      },
      orderBy: [{ month: 'asc' }, { planFamily: 'asc' }, { source: 'asc' }],
    });
  }

  /** Creating a month's target is open to sales support (0003 SETTINGS C); changing one needs U (admins). */
  async createTarget(user: AuthUser, dto: CreateTargetDto) {
    const tenantId = tenantForCreate(user, dto.tenantId);
    const family = await this.prisma.plan.findFirst({ where: { tenantId, family: { equals: dto.planFamily, mode: 'insensitive' } } });
    if (!family) throw new BadRequestException('No plan has this family');
    try {
      return await this.prisma.activationTarget.create({
        data: {
          tenantId,
          month: new Date(`${dto.month}-01T00:00:00Z`),
          planFamily: family.family,
          source: dto.source,
          target: dto.target,
          createdById: user.id,
          updatedById: user.id,
        },
      });
    } catch (e) {
      rethrowUniqueViolation(e, 'A target for this month, plan family and source already exists');
    }
  }

  async updateTarget(user: AuthUser, id: string, dto: UpdateTargetDto) {
    const target = await this.prisma.activationTarget.findFirst({ where: { AND: [{ id }, tenantWhere(user)] } });
    if (!target) throw new NotFoundException();
    return this.prisma.activationTarget.update({ where: { id }, data: { target: dto.target, updatedById: user.id } });
  }
}

