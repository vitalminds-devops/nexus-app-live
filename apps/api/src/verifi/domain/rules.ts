// Copied from docs/verifi/verifi-rebuild.md Appendix A3; only import paths changed.
import {
  SPEED_PASS_PERCENT,
  minimumDownloadMbps,
  type Requirement,
  type VisionResult,
  type EvidenceStatus,
} from '@nexus/verifi-shared';
import { requiredDownloadMbps } from './plan-speed.js';
const retiredChecks: Record<string, string[]> = {
  POWER_NAP: ['assignedPortVisible', 'patchCordConnected', 'appropriateConnector'],
  POWER_NIU: [
    'fiberFixedInNiu',
    'fiberLabelVisible',
    'niuVisible',
    'patchCordConnected',
    'appropriateConnector',
  ],
};
export function evaluate(
  requirement: Requirement,
  result: VisionResult,
  job: {
    napCode: string;
    portNumber: string;
    modemSerial: string;
    planMbps: number;
    inventorySnapshot?: unknown;
  },
) {
  // Each photo usually shows only one of the two route views; routeEvidence below judges them together.
  const routeViews =
    requirement.code === 'LAST_POLE_MIDSPAN' ? ['lastPoleVisible', 'midspanToHouseVisible'] : [];
  const requiresSpeedTarget =
    requirement.code === 'SPEED_TEST' || requirement.code === 'SUBSCRIBER_SELFIE';
  // The power meter photos need only the meter and its dBm reading: older jobs (and the model) may
  // still report the port, NIU, fiber, label, patch cord or connector, and those never decide it.
  const retired = retiredChecks[requirement.code] ?? [];
  const findings = result.findings.filter((f) => !retired.includes(f.key));
  // The job order's plan speed is the only target: the technician cannot enter one.
  const plan = requiredDownloadMbps(job);
  const keys = requirement.checks.filter(
    (key) => !routeViews.includes(key) && !retired.includes(key),
  );
  for (const key of keys)
    if (!findings.some((f) => f.key === key))
      findings.push({
        key,
        result: 'UNCERTAIN',
        explanation: 'The model did not assess this required check.',
      });
  if (
    requirement.code === 'LAST_POLE_MIDSPAN' &&
    !findings.some((f) => routeViews.includes(f.key) && f.result === 'PASS')
  )
    findings.push({
      key: 'routeEvidence',
      result: 'UNCERTAIN',
      explanation: 'This image must clearly show either the last pole or the midspan.',
    });
  if (requirement.code === 'MODEM_SERIAL') {
    const fold = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const read = result.extracted.serialNumber,
      expected = job.modemSerial.trim();
    findings.push(
      !fold(expected)
        ? {
            key: 'serialMatch',
            result: 'UNCERTAIN',
            explanation:
              'Enter the modem serial on the job order, then retry verification on this photo.',
          }
        : read === null || !fold(read)
          ? {
              key: 'serialMatch',
              result: 'UNCERTAIN',
              explanation: 'Retake the photo with the entire modem serial clearly readable.',
            }
          : fold(read) === fold(expected)
            ? {
                key: 'serialMatch',
                result: 'PASS',
                explanation: `The photo shows “${read}”, which matches the modem serial entered on the job order (“${expected}”).`,
              }
            : {
                key: 'serialMatch',
                result: 'FAIL',
                explanation: `The photo shows “${read}”. The modem serial entered on the job order is “${expected}”. Check the entry and photograph the installed modem with the correct serial.`,
              },
    );
  }
  if (['POWER_NAP', 'POWER_NIU'].includes(requirement.code))
    findings.push({
      key: 'wavelength1490',
      result:
        result.extracted.wavelength === null
          ? 'UNCERTAIN'
          : result.extracted.wavelength === 1490
            ? 'PASS'
            : 'FAIL',
      explanation:
        result.extracted.wavelength === null
          ? 'Wavelength could not be read.'
          : `Wavelength: ${result.extracted.wavelength} nm; required: 1490 nm.`,
    });
  // Both meter readings, at the NAP and at the NIU, must be -15 to -24 dBm.
  if (['POWER_NAP', 'POWER_NIU'].includes(requirement.code)) {
    const power = result.extracted.powerDbm;
    findings.push({
      key: 'powerRange',
      result: power === null ? 'UNCERTAIN' : power >= -24 && power <= -15 ? 'PASS' : 'FAIL',
      explanation:
        power === null
          ? 'Power reading could not be read.'
          : `Power: ${power} dBm; required: -15 to -24 dBm.`,
    });
  }
  if (requiresSpeedTarget) {
    const download = result.extracted.downloadMbps;
    const hasPlan = Number.isFinite(plan) && plan > 0;
    // Compared in whole percents: 200 × 0.3 in floating point is just above 60, failing 60 Mbps.
    const minimum = minimumDownloadMbps(plan);
    const tooSlow = download !== null && download * 100 < plan * SPEED_PASS_PERCENT;
    findings.push({
      key: 'speedTarget',
      result: !hasPlan || download === null ? 'UNCERTAIN' : tooSlow ? 'FAIL' : 'PASS',
      explanation: !hasPlan
        ? 'The subscribed plan speed is not recorded on this job, so the download cannot be checked against the plan. Record the client’s subscribed speed on the job order, then retry verification.'
        : download === null
          ? `The subscribed plan is ${plan} Mbps, but the test’s download speed could not be read. Retake the photo with the completed download result clearly visible.`
          : tooSlow
            ? `The client’s subscribed plan is ${plan} Mbps, so the download must be at least ${minimum} Mbps (${SPEED_PASS_PERCENT}% of the plan). The speed test shows a download of ${download} Mbps, which is below that. Rerun the speed test and retake the photo when the download result is at least ${minimum} Mbps.`
            : `The client’s subscribed plan is ${plan} Mbps. The speed test shows a download of ${download} Mbps, which meets the minimum of ${minimum} Mbps (${SPEED_PASS_PERCENT}% of the plan).`,
    });
  }
  // Only a clear pass on every check passes; anything unclear is retaken. A route view that is
  // merely the other view (UNCERTAIN) is judged by routeEvidence, but a FAIL (for example a photo
  // of a screen) always blocks.
  const status: EvidenceStatus =
    findings.length &&
    findings.every(
      (f) => f.result === 'PASS' || (routeViews.includes(f.key) && f.result !== 'FAIL'),
    )
      ? 'PASSED'
      : 'RETAKE_REQUIRED';
  return { status, findings };
}
