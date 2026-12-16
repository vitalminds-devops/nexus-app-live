import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { serializable } from '../shared/verifi-tx.js';

const EDITABLE = ['IN_PROGRESS', 'RETAKE_REQUIRED'] as const;
// An administrator's retake request is final; the AI never overwrites it.
const SENT_BACK = { decisions: { where: { decision: 'RETAKE_REQUIRED' as const }, select: { id: true } } };
/** How long a claimed photo is held: longer than one check with its retries (90 s timeout, 1 retry). */
const LEASE_MINUTES = 15;

export interface RunRecord {
  provider: string;
  model: string;
  ruleVersion: number;
  promptVersion: string;
  status: 'PASSED' | 'RETAKE_REQUIRED';
  summary: string;
  suggestion: string | null;
  findings: Prisma.InputJsonValue;
  extracted: Prisma.InputJsonValue;
  expected: Prisma.InputJsonValue;
}

export interface Claim {
  id: string;
  checkAttempts: number;
}

/** verifi_verification_runs and verifi_ai_usage, and the photo reads verification needs. Scoped through the job's tenant. */
@Injectable()
export class VerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The photo with what section 6.4 needs: its job, the job's steps and whether an administrator sent it back. */
  forVerification(photoId: string) {
    return this.prisma.verifiPhoto.findUniqueOrThrow({
      where: { id: photoId },
      select: {
        id: true,
        category: true,
        active: true,
        // Every change that needs a new check (re-check, details edited, drift, replaced, sent back) moves it.
        updatedAt: true,
        sha256: true,
        capturedAt: true,
        createdAt: true,
        latitude: true,
        longitude: true,
        locationAccuracy: true,
        fileId: true,
        ...SENT_BACK,
        job: {
          select: {
            id: true,
            tenantId: true,
            jobOrderId: true,
            status: true,
            createdAt: true,
            scenarios: true,
            activation: true,
            requirements: { select: { code: true, snapshot: true } },
          },
        },
      },
    });
  }

  /** Another active photo of the tenant with the same bytes. */
  async duplicateExists(tenantId: string, sha256: string, photoId: string) {
    return !!(await this.prisma.verifiPhoto.findFirst({ where: { sha256, id: { not: photoId }, active: true, job: { tenantId } }, select: { id: true } }));
  }

  /**
   * Saves the verdict (section 6.4 step 7), unless the photo changed while it was being checked (`seenAt` is its
   * updatedAt when the check began: replaced, sent back, set to re-check after an edit) or its job left an editable
   * status. Doesn't bump the job revision. True when saved.
   */
  record(photoId: string, seenAt: Date, run: RunRecord) {
    // Up to three checks per instance finish together; their serializable saves can abort each other, so each retries.
    return serializable(this.prisma, async (tx) => {
      const current = await tx.verifiPhoto.findUniqueOrThrow({ where: { id: photoId }, select: { active: true, updatedAt: true, job: { select: { status: true } }, ...SENT_BACK } });
      if (current.updatedAt.getTime() !== seenAt.getTime()) return false;
      if (!current.active || current.decisions.length || !(EDITABLE as readonly string[]).includes(current.job.status)) return false;
      await tx.verifiVerificationRun.create({ data: { photoId, ...run } });
      await tx.verifiPhoto.update({ where: { id: photoId }, data: { status: run.status, nextCheckAt: null, checkAttempts: 0 } });
      return true;
    }, 5);
  }

  recordUsage(tenantId: string, usage: { purpose: string; model: string; inputTokens: number; outputTokens: number }) {
    return this.prisma.verifiAiUsage.create({ data: { tenantId, ...usage } });
  }

  /**
   * Claims up to `take` due PENDING photos for this instance (decision 0013 § 14): active, not the SAR, not sent back, on
   * an editable job, oldest first. SKIP LOCKED and the lease (next_check_at) mean another instance never takes the same
   * photo; a photo held by an instance that died is claimed again once its lease ends.
   */
  claim(take: number) {
    return this.prisma.$queryRaw<Claim[]>`
      UPDATE verifi_photos SET next_check_at = now() + make_interval(mins => ${LEASE_MINUTES})
      WHERE id IN (
        SELECT p.id FROM verifi_photos p JOIN verifi_jobs j ON j.id = p.job_id
        WHERE p.status = 'PENDING' AND p.active AND p.category <> 'SIGNED_SAR'
          AND j.status IN ('IN_PROGRESS', 'RETAKE_REQUIRED')
          AND (p.next_check_at IS NULL OR p.next_check_at <= now())
          AND NOT EXISTS (SELECT 1 FROM verifi_review_decisions d WHERE d.photo_id = p.id)
        ORDER BY p.created_at, p.id
        LIMIT ${take}
        FOR UPDATE OF p SKIP LOCKED)
      RETURNING id, check_attempts AS "checkAttempts"`;
  }

  /** A failed check: the photo stays PENDING and is due again after `delayMs`. */
  release(photoId: string, checkAttempts: number, delayMs: number) {
    return this.prisma.verifiPhoto.updateMany({
      where: { id: photoId, status: 'PENDING' },
      data: { checkAttempts, nextCheckAt: new Date(Date.now() + delayMs) },
    });
  }

  /**
   * Checked MODEM_SERIAL and NAP_STENCIL photos whose job order may have changed since (Q0013-5): active, not PENDING,
   * not sent back, on an editable job without saved installation details, with the values their latest run used.
   */
  async driftCandidates() {
    const photos = await this.prisma.verifiPhoto.findMany({
      where: {
        active: true,
        status: { not: 'PENDING' },
        category: { in: ['MODEM_SERIAL', 'NAP_STENCIL'] },
        decisions: { none: {} },
        verifications: { some: {} },
        job: { status: { in: [...EDITABLE] }, activation: { equals: Prisma.AnyNull } },
      },
      select: {
        id: true,
        category: true,
        job: { select: { tenantId: true, jobOrderId: true } },
        verifications: { orderBy: { createdAt: 'desc' }, take: 1, select: { expected: true } },
      },
    });
    return photos.map((p) => ({ id: p.id, category: p.category, tenantId: p.job.tenantId, jobOrderId: p.job.jobOrderId, expected: p.verifications[0].expected }));
  }

  /** Back to PENDING for the worker, unless something already changed them. */
  async markPending(photoIds: string[]) {
    if (!photoIds.length) return 0;
    const { count } = await this.prisma.verifiPhoto.updateMany({
      where: { id: { in: photoIds }, status: { not: 'PENDING' }, active: true },
      data: { status: 'PENDING', nextCheckAt: null, checkAttempts: 0 },
    });
    return count;
  }
}
