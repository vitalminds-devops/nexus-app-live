/**
 * The plan speed a speed test is checked against (decision 0013 § 12): the plan's own download speed, or 0 when
 * none is recorded, which rules.ts reports as "plan speed not recorded". Replaces Appendix A9's Inventory plan-name
 * mapping; rules.ts imports it under A9's name.
 */
export const requiredDownloadMbps = (job: { planMbps: number }) => (Number.isFinite(job.planMbps) && job.planMbps > 0 ? job.planMbps : 0);
