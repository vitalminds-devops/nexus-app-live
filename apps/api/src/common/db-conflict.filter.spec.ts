import { Prisma } from '../generated/prisma/client.js';
import { isDbConflict } from './db-conflict.filter.js';

const known = (code: string, message: string, meta?: Record<string, unknown>) => new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: 'test', meta });

describe('isDbConflict', () => {
  it('recognises a write conflict, a deadlock and a serialization failure', () => {
    expect(isDbConflict(known('P2034', 'Transaction failed'))).toBe(true);
    expect(isDbConflict(known('P2010', 'raw query failed', { code: '40P01' }))).toBe(true);
    expect(isDbConflict(known('P2010', 'raw query failed', { code: '40001' }))).toBe(true);
    expect(isDbConflict(known('P2010', 'ERROR: deadlock detected'))).toBe(true);
  });
  it('leaves every other database error alone', () => {
    expect(isDbConflict(known('P2002', 'Unique constraint failed'))).toBe(false);
    expect(isDbConflict(known('P2010', 'raw query failed', { code: '23514' }))).toBe(false);
    expect(isDbConflict(new Error('deadlock detected'))).toBe(false);
  });
});
