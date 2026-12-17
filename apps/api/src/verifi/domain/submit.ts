import { photosNeeded } from '@nexus/verifi-shared';
import { sarSubmitBlocker, type SarFacts } from './sar.js';

/** What submit decides on (section 6.6), loaded inside its serializable transaction. */
export interface SubmitView {
  status: string;
  /** The job order's Nexus SAR, or null when none was submitted (decision 0013 § 4). */
  sar: SarFacts | null;
  requirements: { code: string; title: string; minPhotos: number; optional: boolean }[];
  /** The job's active photos. */
  photos: { category: string; status: string; sentBack: boolean }[];
}

/**
 * The first reason the job can't be submitted yet, or null (section 2.3, 6.6). A photo that failed its AI check does not
 * block submission; a PENDING one or one an administrator sent back does.
 */
export function submitBlocker(job: SubmitView): string | null {
  if (!['IN_PROGRESS', 'RETAKE_REQUIRED'].includes(job.status)) return 'Start the job before submitting evidence.';
  const sar = sarSubmitBlocker(job.sar);
  if (sar) return sar;
  for (const r of job.requirements) {
    if (r.code === 'SIGNED_SAR') continue;
    const photos = job.photos.filter((p) => p.category === r.code);
    if (photos.length < photosNeeded(r)) return `Missing evidence: ${r.title}.`;
    if (photos.some((p) => p.status === 'PENDING')) return 'Wait for photo checks to finish before submission.';
    if (photos.some((p) => p.sentBack)) return `Retake the photo an administrator sent back: ${r.title}.`;
  }
  return null;
}
