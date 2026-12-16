import {
  isRepairJob,
  optionalEvidence,
  optionalRepairEvidence,
  requiredCount,
  requirements,
  type Requirement,
  type Scenarios,
} from '@nexus/verifi-shared';

export type RequirementSnapshot = Requirement & { version: number };

// The shipped steps; Nexus has no saved guidelines (0013, M2), so every snapshot is version 1.
const GUIDELINE_VERSION = 1;

// Repairs require speed and NIU readings. The NAP reading is optional.
const repairCodes = new Set(['SIGNED_SAR', 'POWER_NAP', 'POWER_NIU', 'SPEED_TEST']);

/** The steps a newly opened job must show (Appendix A7). The snapshot never changes afterwards. */
export function jobRequirements(installationType: string, scenarios: Scenarios) {
  const isRepair = isRepairJob(installationType);
  const optional = isRepair ? optionalRepairEvidence : optionalEvidence;
  return requirements
    .filter((r) => !isRepair || repairCodes.has(r.code))
    .map((r) => {
      const snapshot: RequirementSnapshot = { ...r, version: GUIDELINE_VERSION };
      return { code: r.code, minPhotos: requiredCount(snapshot, scenarios), optional: optional.includes(r.code), snapshot };
    });
}
