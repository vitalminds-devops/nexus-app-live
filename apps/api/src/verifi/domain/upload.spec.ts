import { VerifiConflict, VerifiInvalid } from './errors.js';
import { retakeProblem, retakesUsed } from './retake.js';
import { uploadProblem, type UploadState } from './upload.js';

const base: UploadState = { jobStatus: 'IN_PROGRESS', jobId: 'j', step: { code: 'MODEM_SERIAL', minPhotos: 1 }, activeInCategory: 0, replaced: null, replacing: false };

describe('uploadProblem', () => {
  it('accepts a first photo while the job is assigned, in progress or needs a retake', () => {
    for (const jobStatus of ['ASSIGNED', 'IN_PROGRESS', 'RETAKE_REQUIRED']) expect(uploadProblem({ ...base, jobStatus }, 'MODEM_SERIAL')).toBeNull();
  });

  it('refuses an approved job', () => {
    const e = uploadProblem({ ...base, jobStatus: 'APPROVED' }, 'MODEM_SERIAL');
    expect(e).toBeInstanceOf(VerifiConflict);
    expect(e!.message).toBe('Start an editable job before uploading.');
  });

  it('refuses a category the job doesn\'t require, the SAR and a supporting document with no site condition', () => {
    for (const step of [null, { code: 'SIGNED_SAR', minPhotos: 0 }, { code: 'SUPPORTING_DOCS', minPhotos: 0 }]) {
      const e = uploadProblem({ ...base, step }, 'X');
      expect(e).toBeInstanceOf(VerifiInvalid);
      expect(e!.message).toBe('This category is not required for this job.');
    }
  });

  it('allows up to max(3, minPhotos) new photos per category', () => {
    expect(uploadProblem({ ...base, activeInCategory: 2 }, 'MODEM_SERIAL')).toBeNull();
    expect(uploadProblem({ ...base, activeInCategory: 3 }, 'MODEM_SERIAL')!.message).toBe('Only 3 photos are allowed here. Replace an existing photo instead.');
    expect(uploadProblem({ ...base, step: { code: 'X', minPhotos: 4 }, activeInCategory: 3 }, 'X')).toBeNull();
  });

  it('replaces only an active photo of the same job and category, even at the limit', () => {
    const replaced = { jobId: 'j', category: 'MODEM_SERIAL', active: true };
    expect(uploadProblem({ ...base, activeInCategory: 3, replacing: true, replaced }, 'MODEM_SERIAL')).toBeNull();
    for (const bad of [null, { ...replaced, active: false }, { ...replaced, jobId: 'other' }, { ...replaced, category: 'NAP_POLE' }])
      expect(uploadProblem({ ...base, replacing: true, replaced: bad }, 'MODEM_SERIAL')).toBeInstanceOf(VerifiInvalid);
  });
});

describe('retake limit', () => {
  const own = { replacedWasSentBack: false };
  const sentBack = { replacedWasSentBack: true };

  it('counts replacements except those of a photo an administrator sent back', () => {
    expect(retakesUsed([own, sentBack, own])).toBe(2);
  });

  it('refuses the fourth own retake, but never a retake an administrator asked for, nor when the limit is off', () => {
    expect(retakeProblem([own, own], false, true)).toBeNull();
    expect(retakeProblem([own, own, own], false, true)!.message).toBe('All 3 retakes for this category are used. Contact your supervisor.');
    expect(retakeProblem([own, own, own, sentBack], false, true)).toBeInstanceOf(VerifiConflict);
    expect(retakeProblem([own, own, own], true, true)).toBeNull();
    expect(retakeProblem([own, own, own], false, false)).toBeNull();
  });
});
