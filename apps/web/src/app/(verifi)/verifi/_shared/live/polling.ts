// Live updates are client polling (decision 0013 § 6, § 18; M11 merged into M12): no realtime channel, no notifications.

/** How often an open job page asks again while any photo is still being checked. */
export const JOB_POLL_MS = 12_000;

/** For the job query's `refetchInterval`: poll only while a photo is pending; a verdict changes that photo's updatedAt. */
export const jobRefetchInterval = (job: { photos: { status: string }[] } | undefined) =>
  job?.photos.some((p) => p.status === "PENDING") ? JOB_POLL_MS : false;

/** Lists (dispatches, Validation) refresh when the technician comes back to the app, not on a timer. */
export const listQueryOptions = { refetchOnWindowFocus: true } as const;
