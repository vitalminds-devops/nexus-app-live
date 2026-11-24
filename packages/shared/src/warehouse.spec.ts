import { describe, expect, it } from 'vitest';
import { parseSerialLines } from './warehouse.js';

describe('parseSerialLines', () => {
  it('reads one serial per line with an optional MAC after a tab, comma or spaces', () => {
    expect(parseSerialLines('SN1\tAA:01\r\n\r\nSN2, BB:02\n  SN3  \nSN4   CC:03\n')).toEqual([
      { serialNo: 'SN1', macAddress: 'AA:01' },
      { serialNo: 'SN2', macAddress: 'BB:02' },
      { serialNo: 'SN3' },
      { serialNo: 'SN4', macAddress: 'CC:03' },
    ]);
  });
  it('keeps duplicates for the caller to flag', () => {
    expect(parseSerialLines('SN1\nSN1')).toHaveLength(2);
  });
  it('returns nothing for blank input', () => {
    expect(parseSerialLines(' \n\t\n')).toEqual([]);
  });
});
