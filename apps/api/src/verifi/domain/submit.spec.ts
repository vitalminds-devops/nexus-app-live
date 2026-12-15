import { submitBlocker, type SubmitView } from './submit.js';

const signed = { signedBy: { engineer: true, customer: true } };
const ready: SubmitView = {
  status: 'IN_PROGRESS',
  sar: signed,
  requirements: [
    { code: 'SIGNED_SAR', title: 'Signed SAR / SR', minPhotos: 0, optional: false },
    { code: 'POWER_NIU', title: 'Power meter at NIU', minPhotos: 1, optional: false },
    { code: 'SPEED_TEST', title: 'Speed test', minPhotos: 1, optional: true },
  ],
  photos: [{ category: 'POWER_NIU', status: 'PASSED', sentBack: false }],
};

describe('submitBlocker (section 6.6)', () => {
  it('lets a ready job through, in progress or after a retake', () => {
    expect(submitBlocker(ready)).toBeNull();
    expect(submitBlocker({ ...ready, status: 'RETAKE_REQUIRED' })).toBeNull();
  });

  it('needs a started job', () => {
    for (const status of ['ASSIGNED', 'APPROVED']) expect(submitBlocker({ ...ready, status })).toBe('Start the job before submitting evidence.');
  });

  it('needs the Nexus SAR, with its own message for a missing SAR and for a missing signature', () => {
    expect(submitBlocker({ ...ready, sar: null })).toBe('Complete and sign the digital SAR before submission.');
    expect(submitBlocker({ ...ready, sar: { signedBy: { engineer: true, customer: false } } })).toBe(
      'The SAR is missing a signature. Correct the SAR and have both parties sign it again before submission.',
    );
  });

  it('needs every required photo, but not the optional ones', () => {
    expect(submitBlocker({ ...ready, photos: [] })).toBe('Missing evidence: Power meter at NIU.');
    expect(submitBlocker(ready)).toBeNull();
  });

  it('waits for photo checks to finish', () => {
    expect(submitBlocker({ ...ready, photos: [{ category: 'POWER_NIU', status: 'PENDING', sentBack: false }] })).toBe('Wait for photo checks to finish before submission.');
  });

  it('refuses while a photo an administrator sent back is still there', () => {
    expect(submitBlocker({ ...ready, photos: [{ category: 'POWER_NIU', status: 'RETAKE_REQUIRED', sentBack: true }] })).toBe(
      'Retake the photo an administrator sent back: Power meter at NIU.',
    );
  });

  it('does not block on a photo that failed its AI check', () => {
    expect(submitBlocker({ ...ready, photos: [{ category: 'POWER_NIU', status: 'RETAKE_REQUIRED', sentBack: false }] })).toBeNull();
  });
});
