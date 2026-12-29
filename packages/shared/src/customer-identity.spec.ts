import { describe, expect, it } from 'vitest';
import { identityKey, normalizeBirthday, normalizeMobile, normalizeName } from './customer-identity.js';

describe('customer identity', () => {
  it('agrees across mobile forms', () => {
    for (const m of ['09171234567', '+639171234567', '639171234567', '+63 917-123 4567', '(0917) 123 4567'])
      expect(normalizeMobile(m)).toBe('9171234567');
  });
  it('needs ten digits', () => {
    expect(normalizeMobile('12345')).toBeNull();
    expect(normalizeMobile('')).toBeNull();
    expect(normalizeMobile(null)).toBeNull();
  });
  it('folds accents, case, punctuation and spaces in names', () => {
    expect(normalizeName('  MARÍA  ', 'de la Cruz')).toBe('maria de la cruz');
    expect(normalizeName('Joe', "O'Neil.")).toBe('joe oneil');
    expect(normalizeName('Ana-Liza', 'Reyes')).toBe('ana liza reyes');
    expect(normalizeName('Ñoño', 'Peña')).toBe('nono pena');
  });
  it('treats a blank name part as missing', () => {
    expect(normalizeName('Ana', ' ')).toBeNull();
    expect(normalizeName(null, 'Reyes')).toBeNull();
  });
  it('reads a birthday from a date string, an ISO instant or a Date', () => {
    expect(normalizeBirthday('1990-05-17')).toBe('1990-05-17');
    expect(normalizeBirthday('1990-05-17T00:00:00.000Z')).toBe('1990-05-17');
    expect(normalizeBirthday(new Date('1990-05-17T00:00:00Z'))).toBe('1990-05-17');
    expect(normalizeBirthday('17/05/1990')).toBeNull();
    expect(normalizeBirthday(null)).toBeNull();
  });
  it('ignores spacing and the middle name when matching, so MA. TERESA, MA TERESA and MATERESA agree', () => {
    const a = { lastName: 'Santos', birthday: '1990-05-17', mobileNumber: '09171234567' };
    const key = identityKey({ ...a, firstName: 'MA. TERESA' });
    for (const firstName of ['MA TERESA', 'Ma.Teresa', 'ma  teresa', 'MATERESA']) expect(identityKey({ ...a, firstName })).toBe(key);
    expect(identityKey({ ...a, firstName: 'MA. TERESA', middleName: 'Reyes' } as never)).toBe(key);
    expect(identityKey({ ...a, firstName: 'Maria' })).not.toBe(key);
  });
  it('matches only when name, birthday and mobile are all present and equal', () => {
    const a = { firstName: 'Maria', lastName: 'Santos', birthday: '1990-05-17', mobileNumber: '09171234567' };
    expect(identityKey(a)).toBe(identityKey({ ...a, firstName: 'MARÍA', mobileNumber: '+63 917 123 4567', birthday: new Date('1990-05-17') }));
    expect(identityKey({ ...a, birthday: '1990-05-18' })).not.toBe(identityKey(a));
    expect(identityKey({ ...a, mobileNumber: '09171234568' })).not.toBe(identityKey(a));
    expect(identityKey({ ...a, birthday: null })).toBeNull();
    expect(identityKey({ ...a, mobileNumber: undefined })).toBeNull();
    expect(identityKey({ ...a, lastName: '' })).toBeNull();
  });
});
