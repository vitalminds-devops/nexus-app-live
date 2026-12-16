import { Inject, Injectable } from '@nestjs/common';
import { MIN_SHARPNESS, type EvidenceStatus, type Requirement, type Scenarios } from '@nexus/verifi-shared';
import sharp from 'sharp';
import { driftedPhotos } from '../domain/drift.js';
import { VerifiUnavailable } from '../domain/errors.js';
import { expectedValues } from '../domain/expected-values.js';
import { frameOnly, imageQuality } from '../domain/quality.js';
import { evaluate } from '../domain/rules.js';
import { allowedMetres, jobSite, metresBetween } from '../domain/site.js';
import { FILES_PORT, type FilesPort } from '../ports/files.port.js';
import { JOB_ORDERS_PORT, type JobOrdersPort } from '../ports/job-orders.port.js';
import { VISION_PORT, type VisionPort } from '../ports/vision.port.js';
import { VERIFI_CONFIG, type VerifiConfig } from '../verifi.config.js';
import { VerificationRepository } from './verification.repository.js';

// Slack for clock drift since the phone last measured its offset from the server.
const CLOCK_TOLERANCE_MS = 5 * 60_000;
const EDITABLE = ['IN_PROGRESS', 'RETAKE_REQUIRED'];

type Finding = { key: string; result: string; explanation: string };

/** Checks one photo (section 6.4, Appendix A10). Throws to leave the photo PENDING for a retry; never fakes a verdict. */
@Injectable()
export class VerificationService {
  constructor(
    private readonly repo: VerificationRepository,
    @Inject(VISION_PORT) private readonly vision: VisionPort,
    @Inject(FILES_PORT) private readonly files: FilesPort,
    @Inject(JOB_ORDERS_PORT) private readonly jobOrders: JobOrdersPort,
    @Inject(VERIFI_CONFIG) private readonly config: VerifiConfig,
  ) {}

  /** Claims up to `take` due PENDING photos for this instance; no other instance checks them meanwhile. */
  claim(take: number) {
    return this.repo.claim(take);
  }

  /** A failed check: the photo stays PENDING and is due again after `delayMs`. */
  async release(photoId: string, checkAttempts: number, delayMs: number) {
    await this.repo.release(photoId, checkAttempts, delayMs);
  }

  /**
   * Q0013-5: sets checked MODEM_SERIAL / NAP_STENCIL photos back to PENDING when their job order's serial, NAP code or
   * port no longer matches what they were checked against. Jobs with saved installation details are left out: those
   * details win, and changing them already re-checks the photos (section 6.5). Returns how many were reset.
   */
  async recheckChangedJobOrders() {
    const candidates = await this.repo.driftCandidates();
    if (!candidates.length) return 0;
    const facts = await this.jobOrders.verificationFactsMany([...new Set(candidates.map((c) => c.jobOrderId))]);
    return this.repo.markPending(driftedPhotos(candidates, facts));
  }

  /** True when a verdict was saved; false when the photo needed none or changed meanwhile. */
  async verify(photoId: string): Promise<boolean> {
    const photo = await this.repo.forVerification(photoId);
    const { job } = photo;
    if (photo.category === 'SIGNED_SAR' || photo.decisions.length) return false;
    if (!photo.active || !EDITABLE.includes(job.status)) return false;
    // Without AI there is no verdict: the photo stays PENDING (not a retake the technician pays for).
    if (!this.vision.enabled()) throw new VerifiUnavailable('Claude AI is disabled or missing its API key; photo left pending.');

    const facts = await this.jobOrders.verificationFacts(job.tenantId, job.jobOrderId);
    if (!facts) throw new VerifiUnavailable('The job order of this photo was not found; photo left pending.');
    // An Activation's details as the technician entered them, else the job order's current ones.
    const expected = expectedValues({ ...facts, activation: job.activation });
    const requirement = job.requirements.find((r) => r.code === photo.category);
    if (!requirement) return false;
    const spec = requirement.snapshot as unknown as Requirement & { version?: number };
    const buffer = await this.files.read(job.id, photo.fileId);

    // The AI call starts first: it is mostly waiting on the network, and the quick checks below run meanwhile.
    const vision = this.vision.analyze(
      buffer,
      spec,
      // Expected serial and plan speed stay out of the model's context; rules.ts compares the reading with the job.
      { napCode: expected.napCode, portNumber: expected.portNumber, scenarios: job.scenarios as Scenarios },
      (usage) => this.repo.recordUsage(job.tenantId, usage).then(() => undefined),
    );
    // A rejection before the quick checks finish must not go unhandled; it is rethrown below.
    vision.catch(() => undefined);

    const findings: Finding[] = [];
    // Blur and darkness are judged above the capture stamp only: its box is sharp, dark text.
    const frame = await frameOnly(buffer);
    const [stats, quality, duplicate] = await Promise.all([
      sharp(frame).stats(),
      imageQuality(frame),
      this.repo.duplicateExists(job.tenantId, photo.sha256, photo.id),
    ]);
    if (quality.sharpnessVariance < MIN_SHARPNESS)
      findings.push({ key: 'sharpness', result: 'UNCERTAIN', explanation: 'The photo may be blurred. Retake it with the subject in focus.' });
    if (stats.channels.slice(0, 3).every((c) => c.mean < 25))
      findings.push({ key: 'darkness', result: 'FAIL', explanation: 'The photo is very dark. Retake with better lighting.' });
    if (duplicate)
      findings.push({ key: 'duplicate', result: 'UNCERTAIN', explanation: 'This exact photo was already uploaded. Take a new photo.' });
    // The capture time comes from the phone, corrected by its clock offset from the server.
    if (
      photo.capturedAt.getTime() > photo.createdAt.getTime() + CLOCK_TOLERANCE_MS ||
      photo.capturedAt.getTime() < job.createdAt.getTime() - CLOCK_TOLERANCE_MS
    )
      findings.push({
        key: 'captureTime',
        result: 'UNCERTAIN',
        explanation: 'The capture time is after the upload or before the job was created. Set the phone clock to automatic and retake.',
      });
    if (photo.latitude === null || photo.longitude === null)
      findings.push({
        key: 'captureLocation',
        result: 'UNCERTAIN',
        explanation: 'No capture location was recorded. Turn on location for the app and retake at the installation site.',
      });
    else if (this.config.siteRadiusMeters > 0) {
      // Nexus job orders have no coordinates (decision 0013 § 2): jobSite skips them; the GPS is still recorded.
      const site = jobSite(null);
      const distance = site && metresBetween(site, { lat: photo.latitude, lng: photo.longitude });
      if (distance !== undefined && distance > allowedMetres(this.config.siteRadiusMeters, photo.locationAccuracy))
        findings.push({
          key: 'siteDistance',
          result: 'UNCERTAIN',
          explanation: `The photo was taken ${Math.round(distance)} m from the job order's location; it must be within ${this.config.siteRadiusMeters} m. Retake it at the installation site.`,
        });
    }

    // A provider failure is rethrown: the photo stays PENDING and the worker retries it.
    const analysis = await vision;
    const quickIssues = findings.length;
    const evaluated = evaluate(spec, analysis.result, expected);
    findings.push(...evaluated.findings);
    const status: EvidenceStatus = evaluated.status === 'PASSED' && !quickIssues ? 'PASSED' : 'RETAKE_REQUIRED';
    return this.repo.record(photo.id, photo.updatedAt, {
      provider: analysis.provider,
      model: analysis.model,
      ruleVersion: spec.version ?? 1,
      promptVersion: analysis.promptVersion,
      status: status as 'PASSED' | 'RETAKE_REQUIRED',
      summary: analysis.result.summary,
      suggestion: analysis.result.suggestion || null,
      findings,
      extracted: analysis.result.extracted,
      // The values this verdict was checked against, kept with the run (section 8).
      expected: { napCode: expected.napCode, portNumber: expected.portNumber, modemSerial: expected.modemSerial, planMbps: expected.planMbps },
    });
  }
}
