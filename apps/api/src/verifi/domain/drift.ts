/** A checked photo and the job-order values its latest verification run used (verifi_verification_runs.expected). */
export interface DriftCandidate {
  id: string;
  category: string;
  jobOrderId: string;
  expected: unknown;
}

/** The job order's values now, as the verification reads them (JobOrdersPort.verificationFacts). */
export interface CurrentFacts {
  napCode: string;
  portNumber: string;
  modemSerial: string;
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * Photos whose job order changed since their last check (Q0013-5, guide section 6.4): the modem serial for MODEM_SERIAL,
 * the NAP code or port for NAP_STENCIL. A job order that is gone is left alone.
 */
export function driftedPhotos(candidates: readonly DriftCandidate[], facts: ReadonlyMap<string, CurrentFacts>): string[] {
  return candidates
    .filter((c) => {
      const now = facts.get(c.jobOrderId);
      const used = (c.expected ?? {}) as Record<string, unknown>;
      if (!now) return false;
      if (c.category === 'MODEM_SERIAL') return text(used.modemSerial) !== now.modemSerial;
      if (c.category === 'NAP_STENCIL') return text(used.napCode) !== now.napCode || text(used.portNumber) !== now.portNumber;
      return false;
    })
    .map((c) => c.id);
}
