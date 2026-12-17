import { Inject, Injectable } from '@nestjs/common';
import { joinAddress, MAX_RETAKES, needsActivationDetails, scenariosSchema, verifiJobTypes, type ActivationDetails, type Scenarios } from '@nexus/verifi-shared';
import { VerifiJobAccessService } from '../access/verifi-job-access.service.js';
import { VerifiConflict, VerifiInvalid, VerifiNotFound } from '../domain/errors.js';
import { activationChanged, isEditable, scenarioEffects } from '../domain/job-edits.js';
import { jobRequirements } from '../domain/job-requirements.js';
import { requiredDownloadMbps } from '../domain/plan-speed.js';
import { submitBlocker } from '../domain/submit.js';
import { AUDIT_PORT, type AuditPort } from '../ports/audit.port.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import { SarService } from '../sar/sar.service.js';
import { VERIFI_CONFIG, type VerifiConfig } from '../verifi.config.js';
import type { ActivationBody, ListJobsQuery, ScenariosBody } from './jobs.dto.js';
import { JOBS_PAGE_SIZE, JobsRepository, type VerifiTx } from './jobs.repository.js';

const JOB_CHANGED = 'Job changed. Reload and retry.';
const NOT_EDITABLE = 'Start the job before changing it.';

@Injectable()
export class JobsService {
  constructor(
    private readonly repo: JobsRepository,
    private readonly access: VerifiJobAccessService,
    private readonly sar: SarService,
    @Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    @Inject(VERIFI_CONFIG) private readonly config: VerifiConfig,
  ) {}

  /**
   * Opens a job order in VeriFi (section 6.2). Admins only look up an existing VeriFi job; an assigned technician
   * creates it the first time, with its requirement snapshot. Opening again returns the same job.
   */
  async open(jobOrderId: string, user: VerifiUser): Promise<{ id: string }> {
    const order = await this.jobOrders.find(user, jobOrderId);
    if (user.role === 'ADMIN') {
      const job = order && (await this.repo.findByJobOrder(user.tenantId, jobOrderId));
      if (!job) throw new VerifiNotFound('No technician has opened this job in VeriFi yet, so it has no SAR or photos to show.');
      return job;
    }
    // Only ACTIVATION and REPAIR job orders are verified (0013 § 10); anything else looks like an unknown job.
    if (
      !order ||
      !(verifiJobTypes as readonly string[]).includes(order.type) ||
      !user.technicianId ||
      !(await this.jobOrders.isAssigned(jobOrderId, user.technicianId))
    )
      throw new VerifiNotFound('Job not found.');

    const existing = await this.repo.findByJobOrder(order.tenantId, jobOrderId);
    if (existing) return existing;
    const scenarios = scenariosSchema.parse({});
    const created = await this.repo.transaction(async (tx) => {
      const job = await this.repo.create(tx, {
        tenantId: order.tenantId,
        jobOrderId,
        installationType: order.type,
        scenarios,
        createdById: user.id,
        requirements: jobRequirements(order.type, scenarios),
      });
      await this.record(tx, order.tenantId, user, 'INVENTORY_JOB_LINKED', job.id, { jobOrderId });
      return job;
    });
    // Another request opened it first: return that job.
    return created ?? (await this.repo.findByJobOrder(order.tenantId, jobOrderId))!;
  }

  /** The job order's VeriFi job, if a technician opened it, with the installation details they saved (draft). */
  summaryForJobOrder(tenantId: string | null, jobOrderId: string) {
    return this.repo.summaryForJobOrder(tenantId, jobOrderId);
  }

  /** Started jobs: a technician's own team's, or every team's for an admin. */
  async list(user: VerifiUser, q: ListJobsQuery) {
    const technicianId = user.role === 'TECHNICIAN' ? user.technicianId : null;
    const { status: _tab, page: _page, ...filters } = q;
    const [{ total, rows }, counts] = await Promise.all([
      this.repo.list({ tenantId: user.tenantId, technicianId, ...q }),
      this.repo.listCounts({ tenantId: user.tenantId, technicianId, ...filters }),
    ]);
    return {
      page: q.page,
      pageSize: JOBS_PAGE_SIZE,
      total,
      counts,
      rows: rows.map(({ jobOrder: jo, ...job }) => ({
        ...job,
        jobOrder: {
          id: jo.id,
          joNumber: jo.joNumber,
          customerName: `${jo.customer.firstName} ${jo.customer.lastName}`.trim(),
          address: joinAddress([jo.serviceStreet, jo.serviceBarangay, jo.serviceCity, jo.serviceProvince]),
        },
      })),
    };
  }

  /** The job page (section 7): the VeriFi job plus the job order fields read from Nexus, never stored. */
  async get(id: string, user: VerifiUser) {
    const { jobOrderId } = await this.access.accessibleJob(id, user);
    const [job, jobOrder, sar] = await Promise.all([this.repo.detail(id), this.jobOrders.details(user, jobOrderId), this.sar.summary(user.tenantId, jobOrderId)]);
    if (!jobOrder) throw new VerifiNotFound('Job not found.');
    const activation = job.activation as Partial<ActivationDetails> | null;
    return {
      ...job,
      jobOrder: {
        ...jobOrder,
        // The installation details the technician saved win until FOC Installed writes them to the job order.
        napCode: activation?.napCode ?? jobOrder.napCode,
        portNumber: activation?.portNumber ?? jobOrder.portNumber,
        modemSerial: activation?.modemSerial ?? jobOrder.modemSerial,
        bundleBoxSerial: activation?.bundleBoxSerial ?? jobOrder.bundleBoxSerial,
      },
      // The speed-test target's base (decision 0013 § 12); null when the plan has no speed recorded.
      requiredDownloadMbps: requiredDownloadMbps(jobOrder) || null,
      retakeLimit: this.config.retakeLimitEnabled ? MAX_RETAKES : null,
      // The Nexus SAR: its state and where Nexus serves the form and the PDF (decision 0013 § 4).
      sar,
    };
  }

  /** Start: ASSIGNED → IN_PROGRESS. A job already started (or approved) is returned unchanged. */
  async start(id: string, user: VerifiUser) {
    await this.access.accessibleJob(id, user);
    await this.repo.transaction(async (tx) => {
      const job = await this.repo.forEdit(tx, id);
      // Losing the race to another start (or the first upload) is fine: the job is started either way.
      if (job.status === 'ASSIGNED') await this.repo.update(tx, id, job.revision, user.id, { status: 'IN_PROGRESS' });
    });
    return this.get(id, user);
  }

  /** Site conditions (section 6.5), in a serializable transaction. */
  async updateScenarios(id: string, user: VerifiUser, body: ScenariosBody) {
    await this.access.accessibleJob(id, user);
    await this.repo.serializable(async (tx) => {
      const job = await this.editable(tx, id, body.revision);
      const before = job.scenarios as Partial<Scenarios>;
      const effects = scenarioEffects(before, body.scenarios);
      if (!(await this.repo.update(tx, id, job.revision, user.id, { scenarios: body.scenarios }))) throw new VerifiConflict(JOB_CHANGED);
      await this.repo.setMinPhotos(tx, id, 'SUPPORTING_DOCS', effects.supportingDocsMinPhotos);
      if (effects.supportingDocsMinPhotos === 0) await this.repo.deactivatePhotos(tx, id, 'SUPPORTING_DOCS', user.id);
      if (effects.recheckStencil) await this.repo.recheckPhotos(tx, id, ['NAP_STENCIL'], user.id);
      await this.record(tx, job.tenantId, user, 'JOB_SCENARIOS_UPDATED', id, { before, after: body.scenarios });
    });
    return this.get(id, user);
  }

  /** Installation details of an Activation (section 6.5, decision 0013 § 3: schema only, no NAP lookup). */
  async saveActivation(id: string, user: VerifiUser, body: ActivationBody) {
    await this.access.accessibleJob(id, user);
    await this.repo.transaction(async (tx) => {
      const job = await this.editable(tx, id, body.revision);
      if (!needsActivationDetails(job)) throw new VerifiInvalid('Only Activation job orders have installation details.');
      const before = job.activation as Partial<ActivationDetails> | null;
      if (!(await this.repo.update(tx, id, job.revision, user.id, { activation: body.activation }))) throw new VerifiConflict(JOB_CHANGED);
      if (activationChanged(before, body.activation)) await this.repo.recheckPhotos(tx, id, ['MODEM_SERIAL', 'NAP_STENCIL'], user.id);
      await this.record(tx, job.tenantId, user, 'JOB_ACTIVATION_SAVED', id, { before, after: body.activation });
    });
    return this.get(id, user);
  }

  /**
   * Submit (section 6.6): approves the job once every required photo is in and checked, none is waiting on an
   * administrator's retake, and the Nexus SAR is completed and signed (decision 0013 § 4, M9). Serializable.
   */
  async submit(id: string, user: VerifiUser) {
    const { tenantId, jobOrderId } = await this.access.accessibleJob(id, user);
    await this.repo.serializable(async (tx) => {
      const job = await this.repo.forSubmit(tx, id);
      // The Nexus SAR, read inside this transaction and share-locked until it commits: approval never rests on
      // signatures removed or superseded in the meantime.
      const sar = await this.sar.lockedRecord(tx, tenantId, jobOrderId);
      const problem = submitBlocker({ ...job, sar });
      if (problem) throw new VerifiInvalid(problem);
      if (!(await this.repo.update(tx, id, job.revision, user.id, { status: 'APPROVED', approvedAt: new Date() })))
        throw new VerifiConflict('Evidence changed. Refresh and submit again.');
      await this.record(tx, tenantId, user, 'JOB_SUBMITTED', id, { jobOrderId, sarNumber: sar?.number ?? null, sarRevision: sar?.revision ?? null });
    });
    // Nothing runs after commit: no notifications (decision 0013 § 6) and no live push (clients poll, § 6).
    return this.get(id, user);
  }

  /**
   * An administrator's retake request reopens the job (section 6.7), inside the request's transaction: RETAKE_REQUIRED,
   * no longer approved, revision bumped. False when the job changed since `job` was read.
   */
  recordRetakeRequest(tx: VerifiTx, job: { id: string; revision: number }, actorId: string) {
    return this.repo.update(tx, job.id, job.revision, actorId, { status: 'RETAKE_REQUIRED', approvedAt: null });
  }

  /**
   * An upload's change to its job, inside the upload's transaction (section 6.3 step 8): bumps the revision, and the
   * first photo starts an ASSIGNED job. False when the job changed since `job` was read.
   */
  recordUpload(tx: VerifiTx, job: { id: string; status: string; revision: number }, actorId: string) {
    return this.repo.update(tx, job.id, job.revision, actorId, job.status === 'ASSIGNED' ? { status: 'IN_PROGRESS' } : {});
  }

  private async editable(tx: VerifiTx, id: string, revision: number) {
    const job = await this.repo.forEdit(tx, id);
    if (job.revision !== revision) throw new VerifiConflict(JOB_CHANGED);
    if (!isEditable(job.status)) throw new VerifiConflict(NOT_EDITABLE);
    return job;
  }

  private record(tx: VerifiTx, tenantId: string, user: VerifiUser, action: string, jobId: string, data: Record<string, unknown>) {
    return this.audit.record(tx, { tenantId, actorId: user.id, action, entity: 'verifi_job', entityId: jobId, data });
  }
}
