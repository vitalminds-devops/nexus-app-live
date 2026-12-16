/// <reference types="multer" />
import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import { createHash, randomUUIDv7 } from 'node:crypto';
import { createReadStream, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { VerifiJobAccessService } from '../access/verifi-job-access.service.js';
import { VerifiConflict, VerifiGone, VerifiInvalid, VerifiNotFound, VerifiUnprocessable } from '../domain/errors.js';
import { retakeProblem } from '../domain/retake.js';
import { uploadProblem } from '../domain/upload.js';
import { JobsService } from '../jobs/jobs.service.js';
import { AUDIT_PORT, type AuditPort } from '../ports/audit.port.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { FILES_PORT, type FilesPort } from '../ports/files.port.js';
import { VERIFI_CONFIG, type VerifiConfig } from '../verifi.config.js';
import { inspectPhoto } from './photo-image.js';
import type { UploadBody } from './photos.dto.js';
import { PhotosRepository } from './photos.repository.js';

/** The guideline reference images (private: served only to signed-in VeriFi users). apps/api/resources in src, dist and the Docker image. */
export const GUIDELINES_DIR = resolve(import.meta.dirname, '../../../resources/verifi/guidelines');
const NOT_A_PHOTO = 'Choose a JPG, PNG or WebP image.';

@Injectable()
export class PhotosService {
  private guidelines?: Set<string>;

  constructor(
    private readonly repo: PhotosRepository,
    private readonly access: VerifiJobAccessService,
    private readonly jobs: JobsService,
    @Inject(FILES_PORT) private readonly files: FilesPort,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    @Inject(VERIFI_CONFIG) private readonly config: VerifiConfig,
  ) {}

  /** Section 6.3. The new photo is PENDING; the M7 worker checks it. */
  async upload(jobId: string, user: VerifiUser, body: UploadBody, upload: Express.Multer.File | undefined) {
    if (!upload?.size) throw new VerifiInvalid(NOT_A_PHOTO);
    if (upload.size > this.config.maxUploadMb * 1024 * 1024) throw new VerifiInvalid(`The photo is larger than ${this.config.maxUploadMb} MB.`);
    const job = await this.access.accessibleJob(jobId, user);

    const replay = await this.repo.byClientId(job.tenantId, body.clientId);
    if (replay) return this.replayed(replay, jobId);

    const image = await inspectPhoto(upload.buffer, upload.mimetype);
    // Checked before anything is stored, so a changed photo leaves nothing behind.
    if (createHash('sha256').update(upload.buffer).digest('hex') !== body.sha256)
      throw new VerifiUnprocessable('This photo changed after it was taken. Take it again.');

    const fileId = randomUUIDv7();
    const thumbnailFileId = randomUUIDv7();
    try {
      return await this.repo.serializable(async (tx) => {
        const { job: current, state, replacements, replacingSentBack } = await this.repo.uploadState(tx, jobId, body.category, body.replacesId);
        const problem =
          uploadProblem(state, body.category) ??
          (body.replacesId ? retakeProblem(replacements, replacingSentBack, this.config.retakeLimitEnabled) : null);
        if (problem) throw problem;

        const owner = { tenantId: current.tenantId, jobId };
        await this.files.store(tx, owner, user.id, { id: fileId, kind: 'photo', name: upload.originalname || 'photo', bytes: upload.buffer });
        await this.files.store(tx, owner, user.id, { id: thumbnailFileId, kind: 'thumbnail', name: 'thumbnail.webp', bytes: image.thumbnail });
        if (!(await this.jobs.recordUpload(tx, current, user.id))) throw new VerifiConflict('Job changed. Reload and retry.');
        const photo = await this.repo.create(
          tx,
          {
            id: randomUUIDv7(),
            tenantId: current.tenantId,
            jobId,
            category: body.category,
            clientId: body.clientId,
            fileId,
            thumbnailFileId,
            sha256: body.sha256,
            width: image.width,
            height: image.height,
            replacesId: body.replacesId ?? null,
            capturedAt: body.capturedAt,
            latitude: body.latitude ?? null,
            longitude: body.longitude ?? null,
            locationAccuracy: body.locationAccuracy ?? null,
            createdById: user.id,
          },
          body.replacesId ?? null,
        );
        await this.audit.record(tx, {
          tenantId: current.tenantId,
          actorId: user.id,
          action: 'PHOTO_UPLOADED',
          entity: 'verifi_photo',
          entityId: photo.id,
          data: { jobId, category: body.category, replacesId: body.replacesId ?? null, sha256: body.sha256 },
        });
        return photo;
      });
    } catch (e) {
      await this.files.discard(job.tenantId, [fileId, thumbnailFileId]);
      // Two sends of the same photo raced: the other one stored it.
      const raced = await this.repo.byClientId(job.tenantId, body.clientId);
      if (raced) return this.replayed(raced, jobId);
      throw e;
    }
  }

  /** The photo's bytes, or its 640 px thumbnail. Viewing an original is audited. */
  async content(photoId: string, user: VerifiUser, thumbnail: boolean): Promise<StreamableFile> {
    await this.access.accessiblePhoto(photoId, user);
    const photo = await this.repo.files(photoId);
    if (photo.purgedAt) throw new VerifiGone('This photo was removed after the retention period.');
    if (!thumbnail)
      await this.repo.transaction((tx) =>
        this.audit.record(tx, {
          tenantId: photo.job.tenantId,
          actorId: user.id,
          action: 'PHOTO_VIEWED',
          entity: 'verifi_photo',
          entityId: photoId,
          data: { jobId: photo.jobId, category: photo.category },
        }),
      );
    return this.files.open(photo.jobId, thumbnail ? photo.thumbnailFileId : photo.fileId);
  }

  /** A guideline reference image, by its exact file name (e.g. 02-modem-serial-number.png). */
  guideline(image: string) {
    this.guidelines ??= new Set(readdirSync(GUIDELINES_DIR).filter((name) => name.endsWith('.png')));
    if (!this.guidelines.has(image)) throw new VerifiNotFound('Guideline image not found.');
    return new StreamableFile(createReadStream(join(GUIDELINES_DIR, image)), { type: 'image/png' });
  }

  private replayed<T extends { jobId: string }>(photo: T, jobId: string) {
    if (photo.jobId !== jobId) throw new VerifiConflict('Upload identifier already used.');
    return photo;
  }
}
