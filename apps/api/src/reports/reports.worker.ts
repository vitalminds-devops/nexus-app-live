import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { FilesService } from '../files/files.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REPORTS, type Column, type ReportType } from './definitions.js';

const POLL_MS = 2000;
/** One workbook is built in memory; past this the request must narrow its range. */
export const MAX_ROWS = 200_000;
/** A RUNNING job older than this belonged to a process that died; it is queued again. */
const STALE_MINUTES = 15;

/**
 * Builds queued reports outside the request (Inventory P3-8: 2 GB synchronous exports). Jobs are claimed with
 * FOR UPDATE SKIP LOCKED, so several API instances can run this worker without taking the same job.
 */
@Injectable()
export class ReportsWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReportsWorker.name);
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Runs queued jobs one at a time until none is left. Public for tests. */
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.prisma.$executeRaw`
        UPDATE report_jobs SET status = 'QUEUED', started_at = NULL
        WHERE status = 'RUNNING' AND started_at < now() - make_interval(mins => ${STALE_MINUTES})`;
      let id: string | undefined;
      while ((id = await this.claim())) await this.run(id);
    } catch (e) {
      this.logger.error(e);
    } finally {
      this.busy = false;
    }
  }

  private async claim() {
    const [job] = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE report_jobs SET status = 'RUNNING', started_at = now()
      WHERE id = (SELECT id FROM report_jobs WHERE status = 'QUEUED' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id`;
    return job?.id;
  }

  private async run(id: string) {
    const job = await this.prisma.reportJob.findUniqueOrThrow({ where: { id }, include: { tenant: true } });
    const claim = { id, status: 'RUNNING', startedAt: job.startedAt } as const;
    const fileId = randomUUIDv7();
    let pendingFile: ReturnType<FilesService['storeBytes']> | undefined;
    try {
      const def = REPORTS[job.type as ReportType];
      const params = job.params as { from?: string; to?: string; agentId?: string };
      const today = new Date().toISOString().slice(0, 10);
      const ctx = { tenantId: job.tenantId, tz: job.tenant.timezone, from: params.from ?? today, to: params.to ?? today, agentId: params.agentId ?? null };
      const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>`SELECT * FROM (${def.query(ctx)}) r LIMIT ${MAX_ROWS + 1}`;
      if (rows.length > MAX_ROWS) throw new ReportError(`More than ${MAX_ROWS} rows; choose a shorter range`);

      const buffer = await workbook(def.title, def.columns, rows);
      const name = `${job.type}${params.from ? `-${params.from}-${params.to}` : `-${today}`}.xlsx`;
      const actor = { id: job.createdById } as AuthUser;
      const owner = { type: 'REPORT', id, tenantId: job.tenantId } as const;
      await this.prisma.$transaction(async (tx) => {
        pendingFile = this.files.storeBytes(tx, actor, owner, 'REPORT_EXPORT', fileId, name, buffer, AbortSignal.timeout(15_000));
        await pendingFile;
        await tx.reportJob.update({
          where: claim,
          data: { status: 'DONE', fileId, rowCount: rows.length, finishedAt: new Date() },
        });
      }, { timeout: 25_000 });
    } catch (e) {
      if (pendingFile) {
        await Promise.allSettled([pendingFile]);
        await this.files.discardUnpublished(job.tenantId, [fileId], AbortSignal.timeout(5_000)).catch(() => {
          this.logger.warn(`Unable to discard unpublished report file ${job.tenantId}/${fileId}`);
        });
      }
      // Internals stay in the log; the requester sees a generic reason (CRM D34).
      if (!(e instanceof ReportError)) this.logger.error(e);
      const error = e instanceof ReportError ? e.message : 'The report failed; try again or contact an administrator';
      await this.prisma.reportJob.updateMany({ where: claim, data: { status: 'FAILED', error, finishedAt: new Date() } });
    }
  }
}

class ReportError extends Error {}

async function workbook(title: string, columns: Column[], rows: Record<string, unknown>[]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(title.replace(/[*?:\\/[\]]/g, '-').slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? Math.max(12, c.header.length + 2),
    style: c.kind === 'money' ? { numFmt: '#,##0.00' } : undefined,
  }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    // Numeric and bigint values arrive as Decimal / bigint; Excel cells take plain numbers.
    sheet.addRow(Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Prisma.Decimal ? v.toNumber() : typeof v === 'bigint' ? Number(v) : v])));
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
