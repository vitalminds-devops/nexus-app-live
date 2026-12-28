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

  it('refuses a malformed quote instead of losing the rows it swallows', () => {
    expect(() => rowsFromCsv('id,name\n1,"Ana\n2,Ben\n3,Cy', ['id'])).toThrow('Line 2: a quoted value is never closed');
    expect(() => rowsFromCsv('id,name\n1,5" pipe\n2,Ben\n3,6" pipe\n4,Z', ['id'])).toThrow('Line 2: a quote inside an unquoted value');
    expect(() => rowsFromCsv('id,name\n1,"5" pipe"\n2,Ben', ['id'])).toThrow('Line 2: text after a closing quote');
  });

  it('still reads a BOM, CRLF, quoted commas, quoted line breaks and doubled quotes', () => {
    expect(rowsFromCsv('\uFEFF"id",name\r\n1,"Cruz, Juan"\r\n2,"5"" pipe"\r\n3,"two\r\nlines"\r\n4,""\r\n5,"""x"""', ['id', 'name'])).toEqual({
      rows: [{ id: '1', name: 'Cruz, Juan' }, { id: '2', name: '5" pipe' }, { id: '3', name: 'two\r\nlines' }, { id: '4', name: '' }, { id: '5', name: '"x"' }],
      missing: [],
    });
  });
});

describe('parseLegacyMap', () => {
  it('lower-cases the raw values and fills absent parts with nothing', () => {
    expect(parseLegacyMap('{"materialType":{" Kind A ":"REEL"},"mainLocationId":"7"}')).toEqual({
      materialType: { 'kind a': 'REEL' }, materialActive: {}, subscriberStatus: {}, mainLocationId: '7',
    });
  });

  it('accepts a BOM and refuses a repeated key', () => {
    expect(parseLegacyMap('\uFEFF{"materialActive":{"a":true,":b":false}}').materialActive).toEqual({ a: true, ':b': false });
    expect(() => parseLegacyMap('{"materialType":{"a":"REEL","a":"BULK"}}')).toThrow('same key twice');
    expect(() => parseLegacyMap('{"materialType":{},"materialType":{"a":"BULK"}}')).toThrow('same key twice');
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
