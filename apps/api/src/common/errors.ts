import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

/** Turns a unique-constraint violation into 409; rethrows anything else. */
export function rethrowUniqueViolation(e: unknown, message: string): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException(message);
  throw e;
}
