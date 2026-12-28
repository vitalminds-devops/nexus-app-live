import { parseLegacyMap, rowsFromCsv } from './snapshot.js';

describe('rowsFromCsv', () => {
  it('matches headers trimmed and in any case, and trims cells', () => {
    expect(rowsFromCsv('\uFEFF Code ,TYPE\r\n ab-1 , x \r\n', ['code', 'type'])).toEqual({ rows: [{ code: 'ab-1', type: 'x' }], missing: [] });
  });

  it('returns missing required headers instead of throwing', () => {
    expect(rowsFromCsv('code\nA', ['code', 'type']).missing).toEqual(['type']);
    expect(rowsFromCsv('', ['code']).missing).toEqual(['code']);
    // Two columns with one name: which is meant is unknown.
    expect(rowsFromCsv('code,Code\nA,B', ['code']).missing).toEqual(['code']);
  });

  it('skips blank lines, keeps quoted commas and pads short rows', () => {
    expect(rowsFromCsv('id,name,status\n\n1,"Cruz, Juan"\n\n', ['id']).rows).toEqual([{ id: '1', name: 'Cruz, Juan', status: '' }]);
  });

  it('refuses a row with more values than headers, which would shift its columns', () => {
    expect(() => rowsFromCsv('id,name\n1,Cruz, Juan', ['id'])).toThrow('Row 1 has more values than the header');
    expect(rowsFromCsv('id,name\n1,Cruz,', ['id']).rows).toEqual([{ id: '1', name: 'Cruz' }]);
  });
});

describe('parseLegacyMap', () => {
  it('lower-cases the raw values and fills absent parts with nothing', () => {
    expect(parseLegacyMap('{"materialType":{" Kind A ":"REEL"},"mainLocationId":"7"}')).toEqual({
      materialType: { 'kind a': 'REEL' }, materialActive: {}, subscriberStatus: {}, mainLocationId: '7',
    });
  });

  it('refuses unknown targets, unknown parts and values that only differ by case', () => {
    expect(() => parseLegacyMap('{"materialType":{"a":"CABLE"}}')).toThrow('materialType');
    expect(() => parseLegacyMap('{"materialActive":{"a":"true"}}')).toThrow('materialActive');
    expect(() => parseLegacyMap('{"materialTypes":{}}')).toThrow('materialTypes');
    expect(() => parseLegacyMap('{"subscriberStatus":{"act":"ACTIVE","ACT":"ADS"}}')).toThrow('subscriberStatus');
    expect(() => parseLegacyMap('{"materialType":"REEL"}')).toThrow('materialType');
    expect(() => parseLegacyMap('{"mainLocationId":7}')).toThrow('mainLocationId');
    expect(() => parseLegacyMap('[]')).toThrow('JSON object');
  });
});
