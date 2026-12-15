import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { serializable } from '../shared/verifi-tx.js';

const EDITABLE = ['IN_PROGRESS', 'RETAKE_REQUIRED'] as const;
// An administrator's retake request is final; the AI never overwrites it.
const SENT_BACK = { decisions: { where: { decision: 'RETAKE_REQUIRED' as const }, select: { id: true } } };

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
   * Saves the verdict (section 6.4 step 7), unless the photo was replaced, sent back or its job left an editable status
   * while it was being checked. Doesn't bump the job revision. True when saved.
   */
  record(photoId: string, run: RunRecord) {
    // Up to three checks finish together; their serializable saves can abort each other, so each retries.
    return serializable(this.prisma, async (tx) => {
      const current = await tx.verifiPhoto.findUniqueOrThrow({ where: { id: photoId }, select: { active: true, job: { select: { status: true } }, ...SENT_BACK } });
      if (!current.active || current.decisions.length || !(EDITABLE as readonly string[]).includes(current.job.status)) return false;
      await tx.verifiVerificationRun.create({ data: { photoId, ...run } });
      await tx.verifiPhoto.update({ where: { id: photoId }, data: { status: run.status } });
      return true;
    }, 5);
  }

  recordUsage(tenantId: string, usage: { purpose: string; model: string; inputTokens: number; outputTokens: number }) {
    return this.prisma.verifiAiUsage.create({ data: { tenantId, ...usage } });
  }

  /** PENDING photos the worker should check, oldest first: active, not the SAR, not sent back, on an editable job. */
  async pending(exclude: string[], take: number) {
    const rows = await this.prisma.verifiPhoto.findMany({
      where: {
        status: 'PENDING',
        active: true,
        category: { not: 'SIGNED_SAR' },
        id: { notIn: exclude },
        decisions: { none: {} },
        job: { status: { in: [...EDITABLE] } },
      },
      orderBy: { createdAt: 'asc' },
      take,
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }
}
