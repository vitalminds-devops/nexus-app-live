import { scenariosSchema } from '@nexus/verifi-shared';
import { activationChanged, isEditable, scenarioEffects } from './job-edits.js';

const none = scenariosSchema.parse({});
const details = { napCode: 'NAP-01', portNumber: 4, modemSerial: 'ZTEG1', bundleBoxSerial: 'BB-1' };

describe('job edits', () => {
  it('allows changes only while the job is in progress or needs a retake', () => {
    expect(['ASSIGNED', 'IN_PROGRESS', 'RETAKE_REQUIRED', 'APPROVED'].filter(isEditable)).toEqual(['IN_PROGRESS', 'RETAKE_REQUIRED']);
  });

  it('needs a supporting document only while a site condition is ticked, and rechecks the stencil when it changes', () => {
    expect(scenarioEffects(none, { ...none, privateProperty: true })).toEqual({ supportingDocsMinPhotos: 1, recheckStencil: false });
    expect(scenarioEffects({ ...none, privateProperty: true }, none)).toEqual({ supportingDocsMinPhotos: 0, recheckStencil: false });
    expect(scenarioEffects(none, { ...none, stencilUnreadable: true })).toEqual({ supportingDocsMinPhotos: 1, recheckStencil: true });
    // Jobs saved before a condition existed lack its key.
    expect(scenarioEffects({}, none).recheckStencil).toBe(false);
  });

  it('notices any change to the installation details, including the optional NAP port id', () => {
    expect(activationChanged(null, details)).toBe(true);
    expect(activationChanged(details, details)).toBe(false);
    expect(activationChanged(details, { ...details, modemSerial: 'ZTEG2' })).toBe(true);
    expect(activationChanged(details, { ...details, napPortId: 7 })).toBe(true);
  });
});
