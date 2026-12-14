import { activationDetailsSchema, scenariosSchema, verifiJobTypes } from '@nexus/verifi-shared';
import { z } from 'zod';

/** The job revision the client last read; a mismatch is a 409 (section 6.1). */
const revision = z.number().int().min(0);

export const scenariosBody = z.object({ revision, scenarios: scenariosSchema });
export type ScenariosBody = z.infer<typeof scenariosBody>;

// Decision 0013 § 3: no PMS check, so only the schema is validated; napPortId is optional.
export const activationBody = z.object({ revision, activation: activationDetailsSchema });
export type ActivationBody = z.infer<typeof activationBody>;

/** The Validation screen: started jobs, by service type (Installation / Repair) and status (In progress / Approved). */
export const listJobsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  q: z.string().trim().max(100).optional(),
  serviceType: z.enum(verifiJobTypes).optional(),
  status: z.enum(['IN_PROGRESS', 'APPROVED']).optional(),
});
export type ListJobsQuery = z.infer<typeof listJobsQuery>;
