import { Catch, ConflictException, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '../generated/prisma/client.js';

const RETRY = 'Another change to the same records was in progress; nothing was saved. Reload and retry.';
/** SQLSTATE: deadlock_detected, serialization_failure. */
const CONFLICT_STATES = new Set(['40P01', '40001']);

/** True for a transaction the database rolled back because it waited on another in opposite lock order. */
export function isDbConflict(e: unknown): boolean {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const state = (e.meta as { code?: unknown } | undefined)?.code;
  return e.code === 'P2034' || (typeof state === 'string' && CONFLICT_STATES.has(state)) || /deadlock detected|could not serialize access/i.test(e.message);
}

/** A deadlock or serialization failure rolls the whole request back cleanly: tell the caller to retry (409), never 500. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class DbConflictFilter extends BaseExceptionFilter {
  override catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    super.catch(isDbConflict(e) ? new ConflictException(RETRY) : e, host);
  }
}
