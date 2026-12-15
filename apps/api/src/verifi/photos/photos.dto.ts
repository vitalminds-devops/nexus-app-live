import { z } from 'zod';

// Multipart fields arrive as strings; an empty optional field means "not sent".
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

/** Section 6.3: the multipart fields sent with the `photo` file. */
export const uploadBody = z
  .object({
    category: z.string().trim().min(1).max(40),
    /** Made on the phone and reused on every retry, so a replay stores the photo once. */
    clientId: z.uuid(),
    capturedAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
    replacesId: optional(z.uuid()),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i).transform((v) => v.toLowerCase()),
    latitude: optional(z.coerce.number().min(-90).max(90)),
    longitude: optional(z.coerce.number().min(-180).max(180)),
    locationAccuracy: optional(z.coerce.number().min(0)),
  })
  .refine((b) => (b.latitude === undefined) === (b.longitude === undefined), { message: 'Send both latitude and longitude, or neither.', path: ['latitude'] });
export type UploadBody = z.infer<typeof uploadBody>;

/** Section 6.7: why an administrator sends a photo back; the technician sees it on the job page. */
export const retakeBody = z.object({ reason: z.string().trim().min(5).max(500) });
export type RetakeBody = z.infer<typeof retakeBody>;
