import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UploadState } from '../domain/upload.js';
import type { Replacement } from '../domain/retake.js';
import { serializable, type VerifiTx } from '../shared/verifi-tx.js';

/** What a photo response shows: never a storage key or URL. */
export const PHOTO = {
  id: true,
  jobId: true,
  category: true,
  status: true,
  active: true,
  replacesId: true,
  capturedAt: true,
  createdAt: true,
  width: true,
  height: true,
  latitude: true,
  longitude: true,
  locationAccuracy: true,
} as const;

export interface NewPhoto {
  id: string;
  tenantId: string;
  jobId: string;
  category: string;
  clientId: string;
  fileId: string;
  thumbnailFileId: string;
  sha256: string;
  width: number;
  height: number;
  replacesId: string | null;
  capturedAt: Date;
  latitude: number | null;
  longitude: number | null;
  locationAccuracy: number | null;
  createdById: string;
}

/** verifi_photos. Lookups by photo id are scoped through the job's tenant (0013 § 8). */
@Injectable()
export class PhotosRepository {
  constructor(private readonly prisma: PrismaService) {}

  serializable<T>(work: (tx: VerifiTx) => Promise<T>) {
    return serializable(this.prisma, work);
  }

  transaction<T>(work: (tx: VerifiTx) => Promise<T>) {
    return this.prisma.$transaction(work);
  }

  /** A replayed upload: the photo this device already sent with `clientId`. */
  byClientId(tenantId: string, clientId: string) {
    return this.prisma.verifiPhoto.findUnique({ where: { tenantId_clientId: { tenantId, clientId } }, select: PHOTO });
  }

  /** Everything section 6.3 steps 2, 4 and 5 check, read inside the upload's transaction. */
  async uploadState(tx: VerifiTx, jobId: string, category: string, replacesId: string | undefined) {
    // One after another: a transaction holds one connection, and pg refuses overlapping queries on it (pg 9).
    const job = await tx.verifiJob.findUniqueOrThrow({ where: { id: jobId }, select: { id: true, tenantId: true, status: true, revision: true } });
    const step = await tx.verifiJobRequirement.findUnique({ where: { jobId_code: { jobId, code: category } }, select: { code: true, minPhotos: true } });
    const activeInCategory = await tx.verifiPhoto.count({ where: { jobId, category, active: true } });
    const replaced = replacesId
      ? await tx.verifiPhoto.findFirst({
          where: { id: replacesId, job: { id: jobId } },
          select: { jobId: true, category: true, active: true, _count: { select: { decisions: true } } },
        })
      : null;
    const replacements = await tx.verifiPhoto.findMany({
      where: { jobId, category, replacesId: { not: null } },
      select: { replaces: { select: { _count: { select: { decisions: true } } } } },
    });
    const state: UploadState = {
      jobStatus: job.status,
      jobId,
      step,
      activeInCategory,
      replaced: replaced && { jobId: replaced.jobId, category: replaced.category, active: replaced.active },
      replacing: !!replacesId,
    };
    const used: Replacement[] = replacements.map((r) => ({ replacedWasSentBack: (r.replaces?._count.decisions ?? 0) > 0 }));
    return { job, state, replacements: used, replacingSentBack: (replaced?._count.decisions ?? 0) > 0 };
  }

  async create(tx: VerifiTx, photo: NewPhoto, replacesId: string | null) {
    if (replacesId) await tx.verifiPhoto.update({ where: { id: replacesId }, data: { active: false, updatedById: photo.createdById } });
    return tx.verifiPhoto.create({ data: { ...photo, updatedById: photo.createdById }, select: PHOTO });
  }

  /** What a retake request (section 6.7) checks, inside its transaction. */
  forRetakeRequest(tx: VerifiTx, photoId: string) {
    return tx.verifiPhoto.findUniqueOrThrow({
      where: { id: photoId },
      select: { active: true, category: true, status: true, jobId: true, job: { select: { id: true, tenantId: true, status: true, revision: true } }, _count: { select: { decisions: true } } },
    });
  }

  /** Sends the photo back: RETAKE_REQUIRED, with the administrator's decision. The AI never overwrites it (M7). */
  async sendBack(tx: VerifiTx, photo: { id: string; tenantId: string; jobId: string }, reason: string, adminId: string) {
    await tx.verifiPhoto.update({ where: { id: photo.id }, data: { status: 'RETAKE_REQUIRED', nextCheckAt: null, updatedById: adminId } });
    return tx.verifiReviewDecision.create({
      data: { tenantId: photo.tenantId, jobId: photo.jobId, photoId: photo.id, decision: 'RETAKE_REQUIRED', reason, createdById: adminId },
      select: { id: true, reason: true, createdAt: true },
    });
  }

  /** What a re-check needs to know about the photo (access already checked). */
  forRecheck(photoId: string) {
    return this.prisma.verifiPhoto.findUniqueOrThrow({
      where: { id: photoId },
      select: { active: true, category: true, jobId: true, job: { select: { tenantId: true, status: true } }, _count: { select: { decisions: true } } },
    });
  }

  /** Back to PENDING for the verification worker. Not a retake and no job revision change. */
  markPending(tx: VerifiTx, photoId: string, actorId: string) {
    return tx.verifiPhoto.update({ where: { id: photoId }, data: { status: 'PENDING', nextCheckAt: null, checkAttempts: 0, updatedById: actorId } });
  }

  /** The files of a photo the caller may already see (access checked by VerifiJobAccessService). */
  files(photoId: string) {
    return this.prisma.verifiPhoto.findUniqueOrThrow({
      where: { id: photoId },
      select: { jobId: true, category: true, fileId: true, thumbnailFileId: true, purgedAt: true, job: { select: { tenantId: true } } },
    });
  }
}
