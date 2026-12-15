// Copied from docs/verifi/verifi-rebuild.md Appendix A6; only import paths changed.
import { activationDetailsSchema, type ActivationDetails } from '@nexus/verifi-shared';

/** The details the technician saved on the job, or undefined when there are none (or they are malformed). */
export function savedActivation(job: { activation?: unknown }): ActivationDetails | undefined {
  const parsed = activationDetailsSchema.safeParse(job.activation);
  return parsed.success ? parsed.data : undefined;
}

/**
 * The NAP, port and modem serial the photos are checked against: what the technician entered
 * before the photos, else the copies synced from the Inventory job order.
 */
export function expectedValues<
  T extends { napCode: string; portNumber: string; modemSerial: string },
>(job: T & { activation?: unknown }) {
  const saved = savedActivation(job);
  return saved
    ? {
        ...job,
        napCode: saved.napCode,
        portNumber: String(saved.portNumber),
        modemSerial: saved.modemSerial,
      }
    : job;
}
