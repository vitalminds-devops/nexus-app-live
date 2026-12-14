import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { VerifiConflict } from '../domain/errors.js';

/** An open transaction, passed back to repositories and to ports (AuditPort, FilesPort). */
export type VerifiTx = Prisma.TransactionClient;

/** Section 6.1: uploads, submit, site conditions, retake requests and SAR saves run serializable; a serialization failure is a 409. */
export async function serializable<T>(prisma: PrismaService, work: (tx: VerifiTx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') throw new VerifiConflict('The job changed during this action. Reload and retry.');
    throw e;
  }
}

/** True for a unique-constraint violation (another request created the same row first). */
export const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
