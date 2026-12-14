import type { JobOrderStatus, JobOrderType } from '@nexus/shared';
import { z } from 'zod';
export const roles = ['ADMIN', 'TECHNICIAN'] as const;
export type Role = (typeof roles)[number];
export const scenariosSchema = z.object({
  privateProperty: z.boolean().default(false),
  bracketRefused: z.boolean().default(false),
  overSpan: z.boolean().default(false),
  // The NAP stencil is faded or missing: its photo need not be readable, and a supporting photo of
  // a temporary label with the NAP code stands in for it.
  stencilUnreadable: z.boolean().default(false),
});
export type Scenarios = z.infer<typeof scenariosSchema>;
export type EvidenceStatus = 'PENDING' | 'PASSED' | 'FAILED' | 'RETAKE_REQUIRED';
export interface Requirement {
  code: string;
  order: number;
  title: string;
  instructions: string;
  checks: string[];
  minPhotos: number;
  sensitive: boolean;
  references: number[];
}
export const requirements: Requirement[] = [
  {
    code: 'SIGNED_SAR',
    order: 1,
    title: 'Signed SAR / SR',
    instructions:
      'Complete the digital service acceptance report and capture engineer and client signatures.',
    checks: [],
    minPhotos: 0,
    sensitive: true,
    references: [],
  },
  {
    code: 'MODEM_SERIAL',
    order: 2,
    title: 'Modem serial number',
    instructions: 'Capture the back of the activated modem with a clear, readable serial number.',
    checks: ['modemBackVisible', 'serialReadable'],
    minPhotos: 1,
    sensitive: false,
    references: [2],
  },
  {
    code: 'SPEED_TEST',
    order: 3,
    title: 'Speed test',
    instructions: 'Show a completed speed test with the download speed clearly readable.',
    checks: ['speedResultsVisible'],
    minPhotos: 1,
    sensitive: false,
    references: [3],
  },
  {
    code: 'NAP_STENCIL',
    order: 4,
    title: 'NAP stencil',
    instructions: 'Capture the NAP stencil with all identification markings visible and readable.',
    checks: ['napStencilReadable'],
    minPhotos: 1,
    sensitive: false,
    references: [4],
  },
  {
    code: 'NAP_BEFORE',
    order: 5,
    title: 'Inside NAP · before patching',
    instructions:
      'Show the inside of the NAP before patching. Point a finger at the assigned subscriber port.',
    checks: ['napInsideVisible', 'fingerAtAssignedPort'],
    minPhotos: 1,
    sensitive: false,
    references: [5],
  },
  {
    code: 'NAP_AFTER',
    order: 6,
    title: 'Inside NAP · after patching',
    instructions:
      'Show the patched connection inside the NAP. Point a finger at the patch cord plugged into the port.',
    checks: ['patchedConnectionVisible', 'fingerAtPatchCord'],
    minPhotos: 1,
    sensitive: false,
    references: [6],
  },
  {
    code: 'POWER_NAP',
    order: 7,
    title: 'Power meter at NAP',
    instructions:
      'Show the power meter set to 1490 nm with its dBm reading clearly visible (must be -15 to -24 dBm).',
    checks: ['meterReadable'],
    minPhotos: 1,
    sensitive: false,
    references: [7],
  },
  {
    code: 'POWER_NIU',
    order: 8,
    title: 'Power meter at NIU',
    instructions:
      'Show the power meter set to 1490 nm with its dBm reading clearly visible (must be -15 to -24 dBm).',
    checks: ['meterReadable'],
    minPhotos: 1,
    sensitive: false,
    references: [8],
  },
  {
    code: 'MODEM_LOCATION',
    order: 9,
    title: 'Actual modem location',
    instructions:
      'Show the modem at its installed location with enough surrounding context. The power adapter cable and the fiber cable must both be plugged into the modem.',
    checks: [
      'modemVisible',
      'powerAdapterConnected',
      'cableConnectedToModem',
      'surroundingContextVisible',
    ],
    minPhotos: 1,
    sensitive: false,
    references: [9],
  },
  {
    code: 'SUBSCRIBER_SELFIE',
    order: 10,
    title: 'Speed test with subscriber',
    instructions:
      'Include the subscriber and speed-test evidence in the photograph. No face recognition or identity matching is performed.',
    checks: ['subscriberVisible', 'speedResultsVisible'],
    minPhotos: 1,
    sensitive: true,
    references: [10],
  },
  {
    code: 'HOUSE_BRACKET',
    order: 11,
    title: 'House bracket location',
    instructions: 'Clearly photograph the house bracket location.',
    checks: ['bracketLocationVisible'],
    minPhotos: 1,
    sensitive: false,
    references: [11],
  },
  {
    code: 'NAP_POLE',
    order: 12,
    title: 'NAP pole',
    instructions: 'Show the NAP pole and relevant installation context.',
    checks: ['napPoleVisible', 'surroundingContextVisible'],
    minPhotos: 1,
    sensitive: false,
    references: [12],
  },
  {
    code: 'LAST_POLE_MIDSPAN',
    order: 13,
    title: 'Last pole & midspan to house',
    instructions:
      'Provide evidence of the last pole and of the midspan to the house. One photo is required; add a second if one view cannot show both.',
    checks: ['lastPoleVisible', 'midspanToHouseVisible'],
    minPhotos: 1,
    sensitive: false,
    references: [13, 14],
  },
  {
    code: 'SUPPORTING_DOCS',
    order: 14,
    title: 'Supporting documents',
    instructions:
      'When crossing private property: owner ID and signed permission. When a house bracket is refused: customer ID and signed refusal. For over-span installation: Channel Manager approval. When the NAP stencil is unreadable: a temporary label on the NAP box showing its NAP code. Otherwise, not applicable.',
    checks: ['requiredDocumentReadable'],
    minPhotos: 0,
    sensitive: true,
    references: [15],
  },
];
/**
 * Joins address parts, skipping any already written out in an earlier part: Inventory's street
 * often holds the full address, which would otherwise repeat the barangay and town.
 */
export function joinAddress(parts: (string | null | undefined)[]) {
  const kept: string[] = [];
  for (const part of parts) {
    const value = part?.trim();
    if (value && !kept.join(', ').toLowerCase().includes(value.toLowerCase())) kept.push(value);
  }
  return kept.join(', ');
}
// Dispatch statuses, mapped from Inventory onto Nexus job-order statuses and types (decision 0013 § 10).
// A technician sets a DISPATCHED job order to one of dispatchStatusOptions in VeriFi (FOC_INSTALLED or
// RESOLVED only once the photo evidence is captured), and its SAR can be filled once the job order has
// reached one of sarReadyStatuses.
export const DISPATCHED = 'DISPATCHED' satisfies JobOrderStatus;
export const FOC_INSTALLED = 'FOC_INSTALLED' satisfies JobOrderStatus;
export const RESOLVED = 'RESOLVED' satisfies JobOrderStatus;
export const sarReadyStatuses = [FOC_INSTALLED, 'ACTIVATED', RESOLVED] as const satisfies readonly JobOrderStatus[];
// Inventory's jo_description `Activation` / `Repair` is the Nexus job-order type ACTIVATION / REPAIR. VeriFi
// verifies only these two, as the old app did.
export const ACTIVATION = 'ACTIVATION' satisfies JobOrderType;
export const REPAIR = 'REPAIR' satisfies JobOrderType;
export const verifiJobTypes = [ACTIVATION, REPAIR] as const satisfies readonly JobOrderType[];
/** As in Inventory: an Activation job order is FOC Installed, any other (Repair, ...) Resolved. */
export const completedStatus = (type?: string | null): JobOrderStatus => (type === ACTIVATION ? FOC_INSTALLED : RESOLVED);
/** What a team can set a Dispatched job order to: an installation (Activation) or a repair (the rest). */
export const dispatchStatusOptions = (type?: string | null): JobOrderStatus[] =>
  completedStatus(type) === FOC_INSTALLED
    ? ['CANCELLED', 'FULL_NAP', 'OVERSPAN', 'RESCHEDULED', 'PENDING', FOC_INSTALLED]
    : ['CANCELLED', 'RESCHEDULED', 'PENDING', RESOLVED];
// Only Activation job orders keep a NAP, port and serials. In VeriFi the technician enters them before the
// photo evidence: the modem serial and NAP photos are checked against them, and they are written to the
// job order when it is set to FOC Installed.
export const needsActivationDetails = (job: { installationType: string }) => job.installationType === ACTIVATION;
const serialText = (message: string) => z.string().trim().min(1, message).max(100);
export const activationDetailsSchema = z.object({
  // Optional until Nexus has NAP data (decision 0013 §3); the technician types the NAP code and port.
  napPortId: z.number().int().positive().optional(),
  napCode: z.string().trim().min(1, 'Enter the NAP code.').max(100),
  portNumber: z.number().int().min(1, 'Enter the port number.').max(9999),
  modemSerial: serialText('Enter the modem serial.'),
  bundleBoxSerial: serialText('Enter the bundle box serial.'),
});
export type ActivationDetails = z.infer<typeof activationDetailsSchema>;
export const sarReady = (dispatchStatus?: string | null) =>
  (sarReadyStatuses as readonly string[]).includes(dispatchStatus?.trim() ?? '');
// Below this Laplacian variance (measured at most 512 px wide) a photo may be blurred.
export const MIN_SHARPNESS = 12;
/**
 * Mean brightness and Laplacian variance (sharpness) of a greyscale image stored row by row. The
 * server's blur check and the capture screen's live hint both use it, so they agree.
 */
export function greyQuality(data: ArrayLike<number>, width: number, height: number) {
  let brightness = 0,
    sum = 0,
    squares = 0,
    n = 0;
  for (let i = 0; i < data.length; i++) brightness += data[i];
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = data[i - 1] + data[i + 1] + data[i - width] + data[i + width] - 4 * data[i];
      sum += lap;
      squares += lap * lap;
      n++;
    }
  return {
    brightness: data.length ? brightness / data.length : 0,
    sharpnessVariance: n ? squares / n - (sum / n) ** 2 : 0,
  };
}
// A speed test passes when its download reaches this share of the job order's plan speed.
export const SPEED_PASS_PERCENT = 30;
/** The lowest passing download for a plan, e.g. 60 Mbps for 200 Mbps (rounded to cents of a Mbps). */
export const minimumDownloadMbps = (planMbps: number) =>
  Math.round(planMbps * SPEED_PASS_PERCENT) / 100;
export const MAX_PHOTOS = 3;
// A JPEG comment the camera writes into a stamped photo, followed by the row (in pixels) where the
// stamp box starts. The server's blur and darkness checks look only above it, never at the stamp.
export const FRAME_MARKER = 'VeriFi-frame-height=';
// Retakes allowed per category on a job.
export const MAX_RETAKES = 3;
// Jobs created before the cap may store a higher minimum; the cap never blocks a required count.
export const photoLimit = (minPhotos: number) => Math.max(MAX_PHOTOS, minPhotos);
export function requiredCount(r: Pick<Requirement, 'code' | 'minPhotos'>, s: Scenarios) {
  if (r.code === 'SIGNED_SAR') return 0;
  return r.code === 'SUPPORTING_DOCS'
    ? // Jobs saved before a condition existed lack its key.
      Number(!!(s.privateProperty || s.bracketRefused || s.overSpan || s.stencilUnreadable))
    : r.minPhotos;
}
// Categories a technician may photograph (up to the category's limit) but that never hold up the
// job: missing or failed photos here block neither FOC Installed / Resolved nor submission.
export const optionalEvidence: readonly string[] = ['SPEED_TEST', 'SUBSCRIBER_SELFIE'];
export const optionalRepairEvidence: readonly string[] = ['POWER_NAP'];
export const isRepairJob = (installationType: string) => /repair/i.test(installationType);
/** A job's step, which may say whether it is optional; jobs opened before that use the default. */
export type JobStep = Pick<Requirement, 'code' | 'minPhotos'> & { optional?: boolean | null };
export const isOptional = (r: Pick<JobStep, 'code' | 'optional'>) =>
  r.optional ?? optionalEvidence.includes(r.code);
/** Photos a category needs before the job can go on: none for the SAR or an optional category. */
export const photosNeeded = (r: JobStep) =>
  r.code === 'SIGNED_SAR' || isOptional(r) ? 0 : r.minPhotos;
export const findingSchema = z.object({
  key: z.string().min(1).max(80),
  result: z.enum(['PASS', 'FAIL', 'UNCERTAIN']),
  explanation: z.string().min(1).max(1200),
});
export const visionResultSchema = z.object({
  findings: z.array(findingSchema).max(50),
  extracted: z.object({
    napCode: z.string().nullable(),
    portNumber: z.string().nullable(),
    serialNumber: z.string().nullable(),
    downloadMbps: z.number().nonnegative().nullable(),
    wavelength: z.number().nullable(),
    powerDbm: z.number().nullable(),
    connectionMethod: z.enum(['LAN', 'WIFI', 'UNKNOWN']),
  }),
  summary: z.string().min(1).max(2000),
  // How to retake the photo so it meets the guideline; empty when it already does.
  suggestion: z.string().max(600),
});
export type VisionResult = z.infer<typeof visionResultSchema>;
