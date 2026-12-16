import { photoLimit } from '@nexus/verifi-shared';
import { VerifiConflict, VerifiInvalid } from './errors.js';

/** What an upload is checked against, read inside its transaction (section 6.3 steps 2, 4 and 5). */
export interface UploadState {
  jobStatus: string;
  jobId: string;
  /** The job's step for the uploaded category, if it has one. */
  step: { code: string; minPhotos: number } | null;
  /** Active photos already in the category. */
  activeInCategory: number;
  /** The photo being replaced, when `replacesId` was sent; null when it doesn't exist on this job. */
  replaced: { jobId: string; category: string; active: boolean } | null;
  replacing: boolean;
}

export const isUploadable = (status: string) => status === 'ASSIGNED' || status === 'IN_PROGRESS' || status === 'RETAKE_REQUIRED';

/** The first reason this upload must be refused, or null. The retake limit is checked separately (retake.ts). */
export function uploadProblem(s: UploadState, category: string): Error | null {
  if (!isUploadable(s.jobStatus)) return new VerifiConflict('Start an editable job before uploading.');
  if (!s.step || s.step.minPhotos <= 0 || s.step.code === 'SIGNED_SAR') return new VerifiInvalid('This category is not required for this job.');
  if (s.replacing) {
    const r = s.replaced;
    if (!r || !r.active || r.jobId !== s.jobId || r.category !== category) return new VerifiInvalid('Replace an active photo of this category.');
    return null;
  }
  const limit = photoLimit(s.step.minPhotos);
  if (s.activeInCategory >= limit) return new VerifiConflict(`Only ${limit} photos are allowed here. Replace an existing photo instead.`);
  return null;
}
