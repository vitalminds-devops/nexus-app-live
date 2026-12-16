import { driftedPhotos, type CurrentFacts } from './drift.js';

const used = { napCode: 'NAP-01', portNumber: '4', modemSerial: 'ZTEG1234', planMbps: 200 };
const facts = (over: Partial<CurrentFacts> = {}) => new Map([['jo', { napCode: 'NAP-01', portNumber: '4', modemSerial: 'ZTEG1234', ...over }]]);
const photo = (id: string, category: string, expected: unknown = used) => ({ id, category, jobOrderId: 'jo', expected });

describe('driftedPhotos (Q0013-5)', () => {
  it('re-checks a modem serial photo when the job order serial changed, and nothing else', () => {
    const photos = [photo('serial', 'MODEM_SERIAL'), photo('stencil', 'NAP_STENCIL')];
    expect(driftedPhotos(photos, facts())).toEqual([]);
    expect(driftedPhotos(photos, facts({ modemSerial: 'ZTEG9999' }))).toEqual(['serial']);
  });

  it('re-checks a NAP stencil photo when the NAP code or the port changed', () => {
    const photos = [photo('serial', 'MODEM_SERIAL'), photo('stencil', 'NAP_STENCIL')];
    expect(driftedPhotos(photos, facts({ napCode: 'NAP-02' }))).toEqual(['stencil']);
    expect(driftedPhotos(photos, facts({ portNumber: '5' }))).toEqual(['stencil']);
  });

  it('treats a value that was empty and is still empty as unchanged, and leaves a missing job order alone', () => {
    const blank = photo('serial', 'MODEM_SERIAL', { napCode: '', portNumber: '', modemSerial: '' });
    expect(driftedPhotos([blank], facts({ modemSerial: '' }))).toEqual([]);
    expect(driftedPhotos([blank], facts())).toEqual(['serial']);
    expect(driftedPhotos([photo('x', 'MODEM_SERIAL')], new Map())).toEqual([]);
  });
});
