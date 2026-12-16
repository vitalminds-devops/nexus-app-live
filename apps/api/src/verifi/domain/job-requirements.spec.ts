import { scenariosSchema } from '@nexus/verifi-shared';
import { jobRequirements } from './job-requirements.js';

const none = scenariosSchema.parse({});

describe('jobRequirements', () => {
  it('keeps every step for an installation, with speed test and selfie optional', () => {
    const steps = jobRequirements('ACTIVATION', none);
    expect(steps.map((s) => s.code)).toHaveLength(14);
    expect(steps.filter((s) => s.optional).map((s) => s.code)).toEqual(['SPEED_TEST', 'SUBSCRIBER_SELFIE']);
    expect(steps.find((s) => s.code === 'MODEM_SERIAL')).toMatchObject({ minPhotos: 1, snapshot: { version: 1, title: 'Modem serial number' } });
  });

  it('keeps only the SAR, power and speed steps for a repair, with the NAP reading optional', () => {
    const steps = jobRequirements('REPAIR', none);
    expect(steps.map((s) => s.code)).toEqual(['SIGNED_SAR', 'SPEED_TEST', 'POWER_NAP', 'POWER_NIU']);
    expect(steps.filter((s) => s.optional).map((s) => s.code)).toEqual(['POWER_NAP']);
  });

  it('needs a supporting document only when a site condition is ticked', () => {
    const docs = (scenarios = none) => jobRequirements('ACTIVATION', scenarios).find((s) => s.code === 'SUPPORTING_DOCS')!.minPhotos;
    expect(docs()).toBe(0);
    expect(docs({ ...none, overSpan: true })).toBe(1);
  });

  it('needs no photo for the SAR step', () => {
    expect(jobRequirements('REPAIR', none).find((s) => s.code === 'SIGNED_SAR')!.minPhotos).toBe(0);
  });
});
