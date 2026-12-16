import { z } from 'zod';

export const reviewQuery = z.object({
  status: z.enum(['PASSED', 'PENDING', 'RETAKE']).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type ReviewQuery = z.infer<typeof reviewQuery>;

export const reportsQuery = z.object({
  days: z.coerce.number().int().refine((d) => d === 7 || d === 30, 'Choose 7 or 30 days.').default(7),
});
export type ReportsQuery = z.infer<typeof reportsQuery>;
