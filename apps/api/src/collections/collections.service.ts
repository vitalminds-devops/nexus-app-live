/// <reference types="multer" />
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Role } from '@nexus/shared';
import { randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { audit } from '../common/audit.js';
import { rethrowUniqueViolation } from '../common/errors.js';
import { tenantForCreate, tenantList, tenantWhere } from '../common/tenant-scope.js';
import { FilesService, type FileOwner } from '../files/files.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { businessDay } from '../job-orders/numbers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreatePaymentDto, ListIbasRowsQuery, ListPaymentsQuery, SaveDailyDto, UpdatePaymentDto } from './collections.dto.js';
import { IbasCsvError, netAmount } from './ibas-csv.js';
import { parseIbasUpload } from './ibas-xlsx.js';

const ADMINS: readonly Role[] = ['SUPER_ADMIN', 'ADMIN'];
const PERSON = { select: { id: true, firstName: true, lastName: true } } as const;
const OPTION = { select: { id: true, name: true } } as const;
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

function positive(amount: string) {
  const d = new Prisma.Decimal(amount);
  if (d.lte(0)) throw new BadRequestException('amount must be greater than zero');
  return d;
}

/**
 * Collections (CRM F13–F15). Sign-off is enforced here and by CHECKs (CRM D8): verify, then approve by someone else.
 * Any change to a day's payments, IBAS rows, manual total or evidence clears its verification; an approved day is
 * locked until an admin reopens it (which clears both, 0003).
 */
@Injectable()
export class CollectionsService {
  private readonly logger = new Logger(CollectionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  // ---- Payments ----

  listPayments(user: AuthUser, q: ListPaymentsQuery) {
    return this.prisma.payment.findMany({
      where: {
        AND: [tenantList(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}],
        customerId: q.customerId,
        collectedAt: { gte: q.from, lt: q.to },
        deletedAt: null,
      },
      include: {
        customer: { select: { id: true, firstName: true, lastName: true, accountNumber: true } },
        paymentType: OPTION,
        bank: OPTION,
        ibasCode: OPTION,
        collector: PERSON,
      },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 200),
    });
  }

  paymentOptions(user: AuthUser, tenantId?: string) {
    return this.prisma.logOption.findMany({
      where: {
        tenantId: tenantForCreate(user, tenantId),
        kind: { in: ['PAYMENT_TYPE', 'BANK', 'IBAS_CODE'] },
        isActive: true,
      },
      select: { id: true, name: true, kind: true, requiresBank: true },
      orderBy: { name: 'asc' },
    });
  }

  async createPayment(user: AuthUser, dto: CreatePaymentDto) {
    const customer = await this.prisma.customer.findFirst({ where: { AND: [{ id: dto.customerId }, tenantWhere(user)], deletedAt: null } });
    if (!customer) throw new BadRequestException('Unknown customer');
    await this.checkPaymentOptions(customer.tenantId, dto);
    const amount = positive(dto.amount);
    return this.writePayment(async (tx) => {
      await this.touchPaymentDays(tx, customer.tenantId, [dto.collectedAt]);
      return tx.payment.create({
        data: {
          ...dto,
          amount,
          netAmount: netAmount(amount, dto.ewtRate),
          tenantId: customer.tenantId,
          collectorId: user.id,
          createdById: user.id,
          updatedById: user.id,
        },
      });
    });
  }

  /** The collector stays the original one (legacy overwrote it with the editor, CRM D9). */
  async updatePayment(user: AuthUser, id: string, dto: UpdatePaymentDto) {
    return this.writePayment(async (tx) => {
      const payment = await this.lockPayment(tx, user, id);
      await this.checkPaymentOptions(payment.tenantId, {
        paymentTypeId: dto.paymentTypeId ?? payment.paymentTypeId,
        bankId: dto.bankId === undefined ? payment.bankId : dto.bankId,
        ibasCodeId: dto.ibasCodeId === undefined ? payment.ibasCodeId : dto.ibasCodeId,
      }, tx);
      const amount = dto.amount === undefined ? payment.amount : positive(dto.amount);
      const ewtRate = dto.ewtRate === undefined ? payment.ewtRate : dto.ewtRate;
      await this.touchPaymentDays(tx, payment.tenantId, [payment.collectedAt, dto.collectedAt ?? payment.collectedAt]);
      return tx.payment.update({ where: { id }, data: { ...dto, amount, netAmount: netAmount(amount, ewtRate), updatedById: user.id } });
    });
  }

  /** Soft delete, admins only (legacy: Admin hard delete). */
  async removePayment(user: AuthUser, id: string) {
    if (!ADMINS.includes(user.role)) throw new ForbiddenException();
    await this.writePayment(async (tx) => {
      const payment = await this.lockPayment(tx, user, id);
      await this.touchPaymentDays(tx, payment.tenantId, [payment.collectedAt]);
      await tx.payment.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id } });
    });
  }

  /** Payment writers take the payment row lock before taking any day lock. */
  private async lockPayment(tx: Prisma.TransactionClient, user: AuthUser, id: string) {
    const scope = tenantWhere(user);
    const [locked] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM payments WHERE id = ${id}::uuid AND deleted_at IS NULL
      ${user.role === 'SUPER_ADMIN' ? Prisma.empty : Prisma.sql`AND tenant_id = ${scope.tenantId ?? null}::uuid`}
      FOR UPDATE`;
    if (!locked) throw new NotFoundException();
    return tx.payment.findUniqueOrThrow({ where: { id: locked.id, ...scope } });
  }

  private async checkPaymentOptions(
    tenantId: string,
    f: { paymentTypeId: string; bankId?: string | null; ibasCodeId?: string | null },
    db: Pick<Prisma.TransactionClient, 'logOption'> = this.prisma,
  ) {
    const type = await this.option(db, tenantId, 'PAYMENT_TYPE', f.paymentTypeId);
    if (f.bankId) await this.option(db, tenantId, 'BANK', f.bankId);
    else if (type.requiresBank) throw new BadRequestException(`A ${type.name} payment needs a bank`);
    if (f.ibasCodeId) await this.option(db, tenantId, 'IBAS_CODE', f.ibasCodeId);
  }

  private async option(db: Pick<Prisma.TransactionClient, 'logOption'>, tenantId: string, kind: 'PAYMENT_TYPE' | 'BANK' | 'IBAS_CODE', id: string) {
    const option = await db.logOption.findFirst({ where: { id, tenantId, kind, isActive: true } });
    if (!option) throw new BadRequestException(`Unknown ${kind.toLowerCase().replace('_', ' ')}`);
    return option;
  }

  private async touchPaymentDays(tx: Prisma.TransactionClient, tenantId: string, at: Date[]) {
    const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const days = [...new Set(at.map((date) => businessDay(date, timezone)))].sort();
    for (const day of days) await this.touchDay(tx, tenantId, day);
  }

  private async writePayment<T>(write: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
      return await this.prisma.$transaction(write);
    } catch (e) {
      rethrowUniqueViolation(e, 'OR number already used');
    }
  }

  // ---- IBAS audit trail ----

  /** One transaction for all rows; rows already imported (same hash) are skipped and counted (CRM D20). */
  async importIbas(user: AuthUser, tenantIdParam: string | undefined, collectedOn: string, upload: Express.Multer.File | undefined) {
    const tenantId = await this.tenant(user, tenantIdParam).then((t) => t.id);
    const mimeType = this.files.check(upload, 'IBAS_EXPORT');
    let rows;
    try {
      rows = await parseIbasUpload(upload!.buffer, mimeType);
    } catch (e) {
      if (e instanceof IbasCsvError) throw new BadRequestException(e.message);
      throw e;
    }
    if (!rows.length) throw new BadRequestException('The file has no rows');

    const id = randomUUIDv7();
    const day = asDate(collectedOn);
    return this.writeDayUpload(user, tenantId, collectedOn, 'IBAS_EXPORT', upload!,
      async (tx, store) => {
        const file = await store({ type: 'IBAS_IMPORT', id, tenantId });
        await tx.ibasImport.create({ data: { id, tenantId, fileId: file.id, collectedOn: day, rowCount: 0, skippedCount: 0, createdById: user.id } });
        const { count } = await tx.ibasAuditRow.createMany({
          data: rows.map((r) => ({ ...r, tenantId, importId: id, collectedOn: day })),
          skipDuplicates: true,
        });
        return tx.ibasImport.update({ where: { id }, data: { rowCount: count, skippedCount: rows.length - count } });
      },
      // shortcut: 50k rows run inside the request; move to a background job if imports get slow (Phase 7 job runner).
      120_000,
    );
  }

  listIbasImports(user: AuthUser) {
    return this.prisma.ibasImport.findMany({
      where: tenantWhere(user),
      include: { createdBy: PERSON, file: { select: { originalName: true, sizeBytes: true } } },
      orderBy: { id: 'desc' },
      take: 100,
    });
  }

  listIbasRows(user: AuthUser, q: ListIbasRowsQuery) {
    return this.prisma.ibasAuditRow.findMany({
      where: { AND: [tenantList(user, q.tenantId), q.after ? { id: { lt: q.after } } : {}], collectedOn: asDate(q.collectedOn) },
      orderBy: { id: 'desc' },
      take: Math.min(q.limit ?? 50, 500),
    });
  }

  async ibasFile(user: AuthUser, importId: string) {
    const imp = await this.prisma.ibasImport.findFirst({ where: { AND: [{ id: importId }, tenantWhere(user)] } });
    if (!imp) throw new NotFoundException();
    return this.files.download('IBAS_IMPORT', imp.id, imp.fileId);
  }

  // ---- Daily reconciliation ----

  /** The day's three totals and its sign-off state. System = net of EWT; legacy compared all three (WORKFLOWS § 5). */
  async day(user: AuthUser, tenantIdParam: string | undefined, date: string) {
    const tenant = await this.tenant(user, tenantIdParam);
    const [[system], [ibas], summary] = await Promise.all([
      this.prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`
        SELECT sum(net_amount) AS total FROM payments
        WHERE tenant_id = ${tenant.id}::uuid AND deleted_at IS NULL
          AND (collected_at AT TIME ZONE ${tenant.timezone})::date = ${date}::date`,
      this.prisma.$queryRaw<{ total: Prisma.Decimal | null }[]>`
        SELECT sum(amount) AS total FROM ibas_audit_rows WHERE tenant_id = ${tenant.id}::uuid AND collected_on = ${date}::date`,
      this.prisma.dailyCollectionSummary.findUnique({
        where: { tenantId_summaryDate: { tenantId: tenant.id, summaryDate: asDate(date) } },
        include: { verifiedBy: PERSON, approvedBy: PERSON },
      }),
    ]);
    const systemTotal = new Prisma.Decimal(system.total ?? 0);
    const ibasTotal = new Prisma.Decimal(ibas.total ?? 0);
    const manual = summary?.manualTotal;
    return {
      date,
      systemTotal,
      ibasTotal,
      summary,
      matchesSystem: manual ? manual.equals(systemTotal) : null,
      matchesIbas: manual ? manual.equals(ibasTotal) : null,
      files: summary ? await this.files.list('DAILY_COLLECTION', summary.id) : [],
    };
  }

  async saveDay(user: AuthUser, tenantIdParam: string | undefined, date: string, dto: SaveDailyDto) {
    const tenant = await this.tenant(user, tenantIdParam);
    await this.prisma.$transaction(async (tx) => {
      await this.touchDay(tx, tenant.id, date);
      await this.upsertDay(tx, tenant.id, date, user, dto);
    });
    return this.day(user, tenant.id, date);
  }

  async verifyDay(user: AuthUser, tenantIdParam: string | undefined, date: string) {
    const tenant = await this.tenant(user, tenantIdParam);
    await this.prisma.$transaction(async (tx) => {
      await this.lockDay(tx, tenant.id, date);
      const { count } = await tx.dailyCollectionSummary.updateMany({
        where: { tenantId: tenant.id, summaryDate: asDate(date), verifiedAt: null },
        data: { verifiedById: user.id, verifiedAt: new Date(), updatedById: user.id },
      });
      if (count === 0) await this.signOffConflict(tx, tenant.id, date, 'already verified');
    });
    return this.day(user, tenant.id, date);
  }

  async approveDay(user: AuthUser, tenantIdParam: string | undefined, date: string) {
    const tenant = await this.tenant(user, tenantIdParam);
    await this.prisma.$transaction(async (tx) => {
      await this.lockDay(tx, tenant.id, date);
      const summary = await tx.dailyCollectionSummary.findUnique({ where: { tenantId_summaryDate: { tenantId: tenant.id, summaryDate: asDate(date) } } });
      if (summary?.verifiedById === user.id) throw new ForbiddenException('The approver must not be the verifier');
      const { count } = await tx.dailyCollectionSummary.updateMany({
        where: { tenantId: tenant.id, summaryDate: asDate(date), verifiedAt: { not: null }, approvedAt: null, verifiedById: { not: user.id } },
        data: { approvedById: user.id, approvedAt: new Date(), updatedById: user.id },
      });
      if (count === 0) await this.signOffConflict(tx, tenant.id, date, 'not verified, or already approved');
    });
    return this.day(user, tenant.id, date);
  }

  /** Admins only: unlocks an approved or verified day; both sign-offs are cleared and the reopen is audited. */
  async reopenDay(user: AuthUser, tenantIdParam: string | undefined, date: string) {
    if (!ADMINS.includes(user.role)) throw new ForbiddenException();
    const tenant = await this.tenant(user, tenantIdParam);
    await this.prisma.$transaction(async (tx) => {
      await this.lockDay(tx, tenant.id, date);
      const summary = await tx.dailyCollectionSummary.findUnique({ where: { tenantId_summaryDate: { tenantId: tenant.id, summaryDate: asDate(date) } } });
      if (!summary?.verifiedAt) throw new ConflictException('The day is not signed off');
      await tx.dailyCollectionSummary.update({
        where: { id: summary.id },
        data: { verifiedById: null, verifiedAt: null, approvedById: null, approvedAt: null, updatedById: user.id },
      });
      await audit(tx, {
        tenantId: tenant.id,
        action: 'collections.reopen',
        entity: 'daily_collection_summaries',
        entityId: summary.id,
        data: { date, verifiedBy: summary.verifiedById, approvedBy: summary.approvedById },
        actorId: user.id,
      });
    });
    return this.day(user, tenant.id, date);
  }

  async attachToDay(user: AuthUser, tenantIdParam: string | undefined, date: string, upload: Express.Multer.File | undefined) {
    const tenant = await this.tenant(user, tenantIdParam);
    this.files.check(upload, 'COLLECTION_EVIDENCE');
    return this.writeDayUpload(user, tenant.id, date, 'COLLECTION_EVIDENCE', upload!, async (tx, store) => {
      const summary = await this.upsertDay(tx, tenant.id, date, user, {});
      return store({ type: 'DAILY_COLLECTION', id: summary.id, tenantId: tenant.id });
    });
  }

  private async writeDayUpload<T>(
    user: AuthUser,
    tenantId: string,
    date: string,
    kind: 'IBAS_EXPORT' | 'COLLECTION_EVIDENCE',
    upload: Express.Multer.File,
    write: (tx: Prisma.TransactionClient, store: (owner: FileOwner) => ReturnType<FilesService['storeBytes']>) => Promise<T>,
    timeout = 25_000,
  ): Promise<T> {
    const id = randomUUIDv7();
    let pendingFile: ReturnType<FilesService['storeBytes']> | undefined;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.touchDay(tx, tenantId, date);
        return write(tx, (owner) => {
          pendingFile = this.files.storeBytes(tx, user, owner, kind, id, upload.originalname, upload.buffer, AbortSignal.timeout(15_000));
          return pendingFile;
        });
      }, { timeout });
    } catch (error) {
      if (pendingFile) {
        await Promise.allSettled([pendingFile]);
        try {
          // A lost acknowledgement can precede commit. Once the day lock is granted,
          // the publisher has finished and the fresh metadata read can see its outcome.
          await this.prisma.$transaction((tx) => this.lockDay(tx, tenantId, date));
          await this.files.discardUnpublished(tenantId, [id], AbortSignal.timeout(5_000));
        } catch {
          this.logger.warn(`Unable to discard unpublished Collections file ${tenantId}/${id}`);
        }
      }
      throw error;
    }
  }

  async dayFile(user: AuthUser, tenantIdParam: string | undefined, date: string, fileId: string) {
    const summary = await this.summary(user, tenantIdParam, date);
    return this.files.download('DAILY_COLLECTION', summary.id, fileId);
  }

  async removeDayFile(user: AuthUser, tenantIdParam: string | undefined, date: string, fileId: string) {
    const tenant = await this.tenant(user, tenantIdParam);
    await this.prisma.$transaction(async (tx) => {
      const summaryId = await this.touchDay(tx, tenant.id, date);
      if (!summaryId) throw new NotFoundException();
      await this.files.remove(user, 'DAILY_COLLECTION', summaryId, fileId, tx);
    });
  }

  private async summary(user: AuthUser, tenantIdParam: string | undefined, date: string) {
    const tenant = await this.tenant(user, tenantIdParam);
    const summary = await this.prisma.dailyCollectionSummary.findUnique({ where: { tenantId_summaryDate: { tenantId: tenant.id, summaryDate: asDate(date) } } });
    if (!summary) throw new NotFoundException();
    return summary;
  }

  private upsertDay(tx: Prisma.TransactionClient, tenantId: string, date: string, user: AuthUser, dto: SaveDailyDto) {
    return tx.dailyCollectionSummary.upsert({
      where: { tenantId_summaryDate: { tenantId, summaryDate: asDate(date) } },
      create: { ...dto, tenantId, summaryDate: asDate(date), createdById: user.id, updatedById: user.id },
      update: { ...dto, updatedById: user.id },
    });
  }

  /** Serializes all day changes, including the first write before a summary exists. */
  private async lockDay(tx: Prisma.TransactionClient, tenantId: string, day: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`collections:${tenantId}:${day}`}, 0))`;
  }

  /**
   * Called inside every transaction that changes a day's figures. Row-locks the day's summary (if any): an approved day
   * refuses the change, a verified one loses its verification.
   */
  private async touchDay(tx: Prisma.TransactionClient, tenantId: string, day: string) {
    await this.lockDay(tx, tenantId, day);
    const [summary] = await tx.$queryRaw<{ id: string; verified_at: Date | null; approved_at: Date | null }[]>`
      SELECT id, verified_at, approved_at FROM daily_collection_summaries
      WHERE tenant_id = ${tenantId}::uuid AND summary_date = ${day}::date FOR UPDATE`;
    if (summary?.approved_at) throw new ConflictException(`Collections for ${day} are approved; an admin must reopen the day first`);
    if (summary?.verified_at) {
      await tx.dailyCollectionSummary.update({ where: { id: summary.id }, data: { verifiedById: null, verifiedAt: null } });
    }
    return summary?.id;
  }

  private async signOffConflict(tx: Prisma.TransactionClient, tenantId: string, date: string, reason: string): Promise<never> {
    const exists = await tx.dailyCollectionSummary.findUnique({ where: { tenantId_summaryDate: { tenantId, summaryDate: asDate(date) } } });
    if (!exists) throw new NotFoundException('Save the day (manual total) before signing it off');
    throw new ConflictException(`The day is ${reason}`);
  }

  private async tenant(user: AuthUser, requested: string | undefined) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantForCreate(user, requested) } });
    if (!tenant) throw new BadRequestException('Unknown tenant');
    return tenant;
  }
}
