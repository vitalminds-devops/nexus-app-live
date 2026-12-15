import { requirements, type VisionResult } from '@nexus/verifi-shared';
import { evaluate } from './rules.js';

const step = (code: string) => requirements.find((r) => r.code === code)!;
const job = { napCode: 'NAP-01', portNumber: '4', modemSerial: 'ZTEG-1234', planMbps: 200 };
const extracted: VisionResult['extracted'] = { napCode: null, portNumber: null, serialNumber: null, downloadMbps: null, wavelength: null, powerDbm: null, connectionMethod: 'UNKNOWN' };
const pass = (...keys: string[]) => keys.map((key) => ({ key, result: 'PASS' as const, explanation: 'ok' }));
const result = (findings: VisionResult['findings'], read: Partial<VisionResult['extracted']> = {}): VisionResult => ({ findings, extracted: { ...extracted, ...read }, summary: 's', suggestion: '' });
const finding = (r: ReturnType<typeof evaluate>, key: string) => r.findings.find((f) => f.key === key);

describe('evaluate (Appendix A3)', () => {
  describe('modem serial', () => {
    const run = (serialNumber: string | null, modemSerial = job.modemSerial) =>
      evaluate(step('MODEM_SERIAL'), result(pass('modemBackVisible', 'serialReadable'), { serialNumber }), { ...job, modemSerial });

    it('passes a match ignoring case, spaces and dashes', () => {
      const r = run('zteg 1234');
      expect(finding(r, 'serialMatch')?.result).toBe('PASS');
      expect(r.status).toBe('PASSED');
    });
    it('fails a mismatch, and is uncertain when unreadable or not entered', () => {
      expect(finding(run('ZTEG9999'), 'serialMatch')?.result).toBe('FAIL');
      expect(finding(run(null), 'serialMatch')?.result).toBe('UNCERTAIN');
      expect(finding(run('---'), 'serialMatch')?.result).toBe('UNCERTAIN');
      const notEntered = run('ZTEG1234', ' ');
      expect(finding(notEntered, 'serialMatch')).toMatchObject({ result: 'UNCERTAIN', explanation: expect.stringContaining('Enter the modem serial') });
      expect(notEntered.status).toBe('RETAKE_REQUIRED');
    });
  });

  describe('power meter', () => {
    const run = (powerDbm: number | null, wavelength: number | null = 1490) =>
      evaluate(step('POWER_NIU'), result(pass('meterReadable'), { powerDbm, wavelength }), job);

    it('needs 1490 nm', () => {
      expect(finding(run(-20), 'wavelength1490')?.result).toBe('PASS');
      expect(finding(run(-20, 1310), 'wavelength1490')?.result).toBe('FAIL');
      expect(finding(run(-20, null), 'wavelength1490')?.result).toBe('UNCERTAIN');
    });
    it('passes -15 and -24 dBm and fails just outside', () => {
      for (const dbm of [-15, -24]) expect(run(dbm).status).toBe('PASSED');
      for (const dbm of [-14.9, -24.1]) expect(finding(run(dbm), 'powerRange')?.result).toBe('FAIL');
    });
    it('ignores retired power checks the model still reports', () => {
      const r = evaluate(step('POWER_NAP'), result([...pass('meterReadable'), { key: 'patchCordConnected', result: 'FAIL', explanation: 'x' }], { powerDbm: -20, wavelength: 1490 }), job);
      expect(r.status).toBe('PASSED');
      expect(finding(r, 'patchCordConnected')).toBeUndefined();
    });
  });

  describe('speed test', () => {
    const run = (downloadMbps: number | null, planMbps = 200) =>
      evaluate(step('SPEED_TEST'), result(pass('speedResultsVisible'), { downloadMbps }), { ...job, planMbps });

    it('passes exactly 30% of the plan (60 Mbps on 200) and fails below', () => {
      expect(run(60).status).toBe('PASSED');
      expect(finding(run(59.9), 'speedTarget')?.result).toBe('FAIL');
    });
    it('is uncertain without a recorded plan speed or a readable download', () => {
      expect(finding(run(100, 0), 'speedTarget')).toMatchObject({ result: 'UNCERTAIN', explanation: expect.stringContaining('plan speed is not recorded') });
      expect(finding(run(null), 'speedTarget')?.result).toBe('UNCERTAIN');
    });
  });

  it('marks a required check the model skipped as UNCERTAIN', () => {
    const r = evaluate(step('MODEM_LOCATION'), result(pass('modemVisible', 'powerAdapterConnected', 'cableConnectedToModem')), job);
    expect(finding(r, 'surroundingContextVisible')).toMatchObject({ result: 'UNCERTAIN', explanation: 'The model did not assess this required check.' });
    expect(r.status).toBe('RETAKE_REQUIRED');
  });

  describe('last pole and midspan', () => {
    const run = (last: 'PASS' | 'FAIL' | 'UNCERTAIN', midspan: 'PASS' | 'FAIL' | 'UNCERTAIN') =>
      evaluate(step('LAST_POLE_MIDSPAN'), result([{ key: 'lastPoleVisible', result: last, explanation: 'x' }, { key: 'midspanToHouseVisible', result: midspan, explanation: 'x' }]), job);

    it('passes when either view is shown and the other is merely not visible', () => {
      expect(run('PASS', 'UNCERTAIN').status).toBe('PASSED');
      expect(run('UNCERTAIN', 'PASS').status).toBe('PASSED');
      expect(run('PASS', 'PASS').status).toBe('PASSED');
    });
    it('needs at least one view, and a FAIL always blocks', () => {
      const none = run('UNCERTAIN', 'UNCERTAIN');
      expect([none.status, finding(none, 'routeEvidence')?.result]).toEqual(['RETAKE_REQUIRED', 'UNCERTAIN']);
      expect(run('PASS', 'FAIL').status).toBe('RETAKE_REQUIRED');
    });
  });
});
