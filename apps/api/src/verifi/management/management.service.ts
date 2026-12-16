import { Inject, Injectable } from '@nestjs/common';
import { requirements } from '@nexus/verifi-shared';
import { mostRetaken, technicianReports } from '../domain/reports.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import { SarService } from '../sar/sar.service.js';
import { VERIFI_CONFIG, type VerifiConfig } from '../verifi.config.js';
import { ManagementRepository, REVIEW_PAGE_SIZE, type ReviewStatus } from './management.repository.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// The old app's windows: Review shows the last 7 days, the photo trend the last 14.
const REVIEW_DAYS = 7;
const TREND_DAYS = 14;

type OpenJob = Awaited<ReturnType<ManagementRepository['openJobs']>>[number];

/** The Admin screens and the dashboard (section 7, ManagementController). Read-only. */
@Injectable()
export class ManagementService {
  constructor(
    private readonly repo: ManagementRepository,
    private readonly sar: SarService,
    @Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort,
    @Inject(VERIFI_CONFIG) private readonly config: VerifiConfig,
  ) {}

  /** The evidence steps as the screens show them (titles, instructions, guideline images). */
  requirements() {
    return requirements;
  }

  /** Home's counts: today's dispatches, SARs still to complete and photos to retake (the technician's own, or all). */
  async dashboard(user: VerifiUser) {
    const technicianId = user.role === 'TECHNICIAN' ? user.technicianId : null;
    const [today, open] = await Promise.all([this.jobOrders.listDispatches(user, technicianId, undefined, 1), this.repo.openJobs(user.tenantId, technicianId)]);
    const sarStates = await this.sarStates(user, open.filter((j) => j.status !== 'ASSIGNED'));
    return {
      jobsToday: today.total,
      sarsToSign: [...sarStates.values()].filter((s) => s !== 'COMPLETED').length,
      retakes: open.reduce((n, j) => n + j.photos.filter((p) => p.status === 'RETAKE_REQUIRED').length, 0),
    };
  }

  async review(user: VerifiUser, status: ReviewStatus | undefined, page: number) {
    const { total, rows } = await this.repo.review(user.tenantId, new Date(Date.now() - REVIEW_DAYS * DAY_MS), status, page);
    return { days: REVIEW_DAYS, page, pageSize: REVIEW_PAGE_SIZE, total, rows };
  }

  async reports(user: VerifiUser, days: number) {
    const { photos, decisions, jobs } = await this.repo.reportRows(user.tenantId, new Date(Date.now() - days * DAY_MS));
    return { days, technicians: technicianReports(photos, decisions, jobs), mostRetaken: mostRetaken(photos) };
  }

  /** Admin → Overview: job progress, photo trend and totals, and the AI's state, pass rate and token use. */
  async overview(user: VerifiUser) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [open, completed, byDay, totals, checks, usage] = await Promise.all([
      this.repo.openJobs(user.tenantId, null),
      this.repo.approvedJobs(user.tenantId),
      this.repo.photosByDay(user.tenantId, new Date(now.getTime() - TREND_DAYS * DAY_MS)),
      this.repo.photoTotals(user.tenantId),
      this.repo.checks(user.tenantId, monthStart),
      this.repo.tokensSince(user.tenantId, monthStart),
    ]);
    const sarStates = await this.sarStates(user, open.filter((j) => j.status === 'IN_PROGRESS' && j.photos.length));
    const total = (statuses: string[]) => totals.filter((t) => statuses.includes(t.status)).reduce((n, t) => n + t._count, 0);
    return {
      jobProgress: {
        notStarted: open.filter((j) => j.status === 'ASSIGNED' || (j.status === 'IN_PROGRESS' && !j.photos.length)).length,
        takingPhotos: open.filter((j) => j.status === 'IN_PROGRESS' && j.photos.length && sarStates.get(j.id) !== 'COMPLETED').length,
        sarSigned: open.filter((j) => j.status === 'IN_PROGRESS' && sarStates.get(j.id) === 'COMPLETED').length,
        withRetakes: open.filter((j) => j.status === 'RETAKE_REQUIRED').length,
        completed,
      },
      photosByDay: byDay,
      allTime: { passed: total(['PASSED']), retake: total(['RETAKE_REQUIRED', 'FAILED']), pending: total(['PENDING']) },
      ai: {
        enabled: this.config.aiEnabled,
        model: this.config.anthropicModel,
        checksThisMonth: checks.checks,
        passedThisMonth: checks.passed,
        tokensThisMonth: usage.tokens,
        callsThisMonth: usage.calls,
        monthlyTokenBudget: this.config.aiMonthlyTokenBudget || null,
      },
    };
  }

  /** The Nexus SAR's state per job, in one query however many jobs are open. */
  private async sarStates(user: VerifiUser, jobs: Pick<OpenJob, 'id' | 'jobOrderId'>[]) {
    const byJobOrder = await this.sar.states(user.tenantId, jobs.map((j) => j.jobOrderId));
    return new Map(jobs.map((j) => [j.id, byJobOrder.get(j.jobOrderId)] as const));
  }
}
