import { describe, expect, it } from 'vitest';
import {
  activationDetailsSchema,
  completedStatus,
  dispatchStatusOptions,
  isOptional,
  isRepairJob,
  joinAddress,
  minimumDownloadMbps,
  needsActivationDetails,
  optionalRepairEvidence,
  photosNeeded,
  requiredCount,
  requirements,
  sarReadyStatuses,
  scenariosSchema,
} from './index.js';

const step = (code: string) => requirements.find((r) => r.code === code)!;
const none = scenariosSchema.parse({});

describe('requiredCount', () => {
  it('needs no photo for the SAR and the step minimum elsewhere', () => {
    expect(requiredCount(step('SIGNED_SAR'), none)).toBe(0);
    expect(requiredCount(step('MODEM_SERIAL'), none)).toBe(1);
  });

  it('needs one supporting document only when a scenario is ticked', () => {
    expect(requiredCount(step('SUPPORTING_DOCS'), none)).toBe(0);
    for (const key of ['privateProperty', 'bracketRefused', 'overSpan', 'stencilUnreadable'] as const)
      expect(requiredCount(step('SUPPORTING_DOCS'), { ...none, [key]: true })).toBe(1);
  });
});

describe('repair vs installation', () => {
  it('detects repairs by installation type', () => {
    expect(isRepairJob('Repair')).toBe(true);
    expect(isRepairJob('REPAIR')).toBe(true);
    expect(isRepairJob('Activation')).toBe(false);
  });

  // The job's requirement snapshot marks POWER_NAP optional on repairs (M4); without that flag it is required.
  it('treats POWER_NAP as optional only when the job step says so', () => {
    expect(optionalRepairEvidence).toEqual(['POWER_NAP']);
    expect(isOptional({ code: 'POWER_NAP' })).toBe(false);
    expect(isOptional({ code: 'POWER_NAP', optional: true })).toBe(true);
  });
});

describe('photosNeeded', () => {
  it('needs nothing for the SAR or an optional step', () => {
    expect(photosNeeded(step('SIGNED_SAR'))).toBe(0);
    expect(photosNeeded(step('SPEED_TEST'))).toBe(0);
    expect(photosNeeded(step('SUBSCRIBER_SELFIE'))).toBe(0);
  });

  it('uses the stored optional flag before the default', () => {
    expect(photosNeeded({ code: 'SPEED_TEST', minPhotos: 1, optional: false })).toBe(1);
    expect(photosNeeded({ code: 'NAP_POLE', minPhotos: 1, optional: true })).toBe(0);
    expect(photosNeeded(step('NAP_POLE'))).toBe(1);
  });
});

describe('joinAddress', () => {
  it('skips parts already written out earlier', () => {
    expect(joinAddress(['12 Rizal St, Barangay San Jose, Calapan', 'San Jose', 'Calapan'])).toBe('12 Rizal St, Barangay San Jose, Calapan');
    expect(joinAddress(['12 Rizal St', ' ', null, 'San Jose', undefined, 'Calapan'])).toBe('12 Rizal St, San Jose, Calapan');
  });
});

describe('minimumDownloadMbps', () => {
  it('is 30% of the plan', () => {
    expect(minimumDownloadMbps(200)).toBe(60);
    expect(minimumDownloadMbps(35)).toBe(10.5);
  });
});

describe('Nexus status mapping (decision 0013 § 10)', () => {
  it('completes an ACTIVATION as FOC_INSTALLED and anything else as RESOLVED', () => {
    expect(completedStatus('ACTIVATION')).toBe('FOC_INSTALLED');
    expect(completedStatus('REPAIR')).toBe('RESOLVED');
  });

  it('offers the old dispatch statuses per job type', () => {
    expect(dispatchStatusOptions('ACTIVATION')).toEqual(['CANCELLED', 'FULL_NAP', 'OVERSPAN', 'RESCHEDULED', 'PENDING', 'FOC_INSTALLED']);
    expect(dispatchStatusOptions('REPAIR')).toEqual(['CANCELLED', 'RESCHEDULED', 'PENDING', 'RESOLVED']);
  });

  it('opens the SAR once the job order is FOC_INSTALLED, ACTIVATED or RESOLVED', () => {
    expect(sarReadyStatuses).toEqual(['FOC_INSTALLED', 'ACTIVATED', 'RESOLVED']);
    expect(isRepairJob('REPAIR')).toBe(true);
    expect(needsActivationDetails({ installationType: 'ACTIVATION' })).toBe(true);
    expect(needsActivationDetails({ installationType: 'REPAIR' })).toBe(false);
  });
});

describe('activationDetailsSchema', () => {
  const details = { napCode: 'NAP-01', portNumber: 4, modemSerial: 'ZTEG1234', bundleBoxSerial: 'BB-9' };

  it('accepts details without a NAP port id (decision 0013)', () => {
    expect(activationDetailsSchema.safeParse(details).success).toBe(true);
  });

  it('keeps the old messages for missing values', () => {
    const result = activationDetailsSchema.safeParse({ ...details, napCode: ' ', modemSerial: '' });
    expect(result.success).toBe(false);
    expect(result.error!.issues.map((i) => i.message)).toEqual(['Enter the NAP code.', 'Enter the modem serial.']);
  });
});
