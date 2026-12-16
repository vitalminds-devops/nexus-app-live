import type { StreamableFile } from '@nestjs/common';

export const FILES_PORT = Symbol('FILES_PORT');

export interface JobFile {
  id: string;
  kind: 'photo' | 'thumbnail';
  name: string;
  bytes: Buffer;
}

/** Nexus private file storage (decision 0006): no public URLs, and no storage key leaves the API. */
export interface FilesPort {
  /** Stores a job's file inside the caller's transaction `tx`: bytes first, then the files row. */
  store(tx: unknown, owner: { tenantId: string; jobId: string }, actorId: string, file: JobFile): Promise<void>;
  /** Deletes the bytes stored under these ids whose rows never committed (a failed upload). */
  discard(tenantId: string, ids: string[]): Promise<void>;
  /** A job's file as a download. */
  open(jobId: string, fileId: string): Promise<StreamableFile>;
  /** A job's file bytes (the verification worker reads the photo). */
  read(jobId: string, fileId: string): Promise<Buffer>;
}
