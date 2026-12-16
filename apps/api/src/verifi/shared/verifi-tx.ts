import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { VerifiConflict } from '../domain/errors.js';

/** An open transaction, passed back to repositories and to ports (AuditPort, FilesPort). */
export type VerifiTx = Prisma.TransactionClient;

/** Section 6.1: uploads, submit, site conditions, retake requests and SAR saves run serializable; a serialization failure is a 409. */
export async function serializable<T>(prisma: PrismaService, work: (tx: VerifiTx) => Promise<T>, retries = 0): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if (!isSerializationFailure(e)) throw e;
      // Background work (verdicts) runs again; a person's action is answered with a 409 instead.
      if (attempt >= retries) throw new VerifiConflict('The job changed during this action. Reload and retry.');
      // A random pause, longer each time, so transactions that aborted each other don't collide again.
      await new Promise((done) => setTimeout(done, (attempt + 1) * (20 + Math.random() * 80)));
    }
  }
}

/**
 * A serialization failure or deadlock: P2034 inside a query, P2010 with SQLSTATE 40001 inside a raw query, and Prisma 7's
 * pg adapter raises the conflict found at COMMIT as a bare `TransactionWriteConflict` error, without the P2034 wrapper.
 */
export const isSerializationFailure = (e: unknown) =>
  (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') ||
  // The same failure inside a raw query (e.g. a FOR SHARE lock on a row changed since the transaction began).
  (e instanceof Prisma.PrismaClientKnownRequestError &&
    e.code === 'P2010' &&
    (e.meta as { driverAdapterError?: { cause?: { originalCode?: string } } } | undefined)?.driverAdapterError?.cause?.originalCode === '40001') ||
  (e instanceof Error && (e.message === 'TransactionWriteConflict' || (e as { cause?: { kind?: string } }).cause?.kind === 'TransactionWriteConflict'));

/** True for a unique-constraint violation (another request created the same row first). */
export const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
