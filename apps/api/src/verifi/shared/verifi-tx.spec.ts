import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { VerifiConflict } from '../domain/errors.js';
import { isSerializationFailure, serializable } from './verifi-tx.js';

const p2034 = new Prisma.PrismaClientKnownRequestError('write conflict', { code: 'P2034', clientVersion: 'test' });
// What Prisma 7's pg adapter throws when COMMIT finds the conflict.
const commitConflict = Object.assign(new Error('TransactionWriteConflict'), { name: 'DriverAdapterError' });

describe('serializable transactions', () => {
  it('recognizes every form of a serialization failure, and nothing else', () => {
    // Inside a raw query (a FOR SHARE lock on a row changed since the transaction began): P2010 with SQLSTATE 40001.
    const raw = (originalCode: string) =>
      new Prisma.PrismaClientKnownRequestError('raw', { code: 'P2010', clientVersion: 'test', meta: { driverAdapterError: { cause: { originalCode } } } });
    expect([p2034, commitConflict, raw('40001')].map(isSerializationFailure)).toEqual([true, true, true]);
    const unique = new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' });
    expect([unique, raw('42601'), new Error('boom')].map(isSerializationFailure)).toEqual([false, false, false]);
  });

  it("answers a person's action with a 409, and retries background work", async () => {
    const failOnce = () => {
      let calls = 0;
      const prisma = { $transaction: vi.fn(async () => (calls++ === 0 ? Promise.reject(commitConflict) : 'saved')) };
      return prisma as unknown as PrismaService & { $transaction: ReturnType<typeof vi.fn> };
    };
    await expect(serializable(failOnce(), async () => 'x')).rejects.toBeInstanceOf(VerifiConflict);
    const prisma = failOnce();
    expect(await serializable(prisma, async () => 'x', 5)).toBe('saved');
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });
});
