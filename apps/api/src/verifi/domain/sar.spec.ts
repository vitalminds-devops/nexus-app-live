import { sarState, sarSubmitBlocker } from './sar.js';

const signed = (engineer: boolean, customer: boolean) => ({ signedBy: { engineer, customer } });

describe('Nexus SAR state (decision 0013 § 4)', () => {
  it('is completed only when submitted and signed by both parties', () => {
    expect(sarState(null)).toBe('MISSING');
    expect(sarState(signed(true, true))).toBe('COMPLETED');
    expect(sarState(signed(true, false))).toBe('UNSIGNED');
    expect(sarState(signed(false, true))).toBe('UNSIGNED');
  });

  it('blocks submission until then, with the guide message', () => {
    expect(sarSubmitBlocker(signed(true, true))).toBeNull();
    for (const sar of [null, signed(true, false)]) expect(sarSubmitBlocker(sar)).toBe('Complete and sign the digital SAR before submission.');
  });
});
