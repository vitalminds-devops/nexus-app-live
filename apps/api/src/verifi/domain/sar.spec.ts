import { sarState, sarSubmitBlocker } from './sar.js';

const signed = (engineer: boolean, customer: boolean) => ({ signedBy: { engineer, customer } });

describe('Nexus SAR state (decision 0013 § 4)', () => {
  it('is completed only when submitted and signed by both parties', () => {
    expect(sarState(null)).toBe('MISSING');
    expect(sarState(signed(true, true))).toBe('COMPLETED');
    expect(sarState(signed(true, false))).toBe('UNSIGNED');
    expect(sarState(signed(false, true))).toBe('UNSIGNED');
  });

  it('blocks submission until then, with its own message for a missing SAR and a missing signature', () => {
    expect(sarSubmitBlocker(signed(true, true))).toBeNull();
    expect(sarSubmitBlocker(null)).toBe('Complete and sign the digital SAR before submission.');
    expect(sarSubmitBlocker(signed(true, false))).toBe('The SAR is missing a signature. Correct the SAR and have both parties sign it again before submission.');
  });
});
