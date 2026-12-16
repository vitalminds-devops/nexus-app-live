// Reports (Admin → Reports): work by technician over the last 7 or 30 days, counted from when photos were sent and
// jobs were approved. Pure: the repository fetches the rows, this counts them.

export interface ReportPhoto {
  category: string;
  status: string;
  /** Who took it. */
  technicianId: string;
  technician: string;
  /** Set when it replaced an earlier photo. */
  replacesId: string | null;
  /** Whether the photo it replaced was sent back by an admin (that retake isn't the technician's). */
  replacedWasSentBack: boolean;
}

export interface ReportDecision {
  /** Whose photo an admin sent back (the photo may be older than the report's window). */
  technicianId: string;
  technician: string;
}

export interface ReportJob {
  /** Who submitted it. */
  technicianId: string;
  technician: string;
}

export interface TechnicianReport {
  technicianId: string;
  technician: string;
  jobsSubmitted: number;
  photos: number;
  /** Share of first photos (not retakes) that passed, 0–1; null with no first photos. */
  firstTryPass: number | null;
  retakes: number;
  sentBack: number;
}

export function technicianReports(photos: ReportPhoto[], decisions: ReportDecision[], jobs: ReportJob[]): TechnicianReport[] {
  const rows = new Map<string, TechnicianReport & { firsts: number; firstPassed: number }>();
  const row = (technicianId: string, technician: string) => {
    let r = rows.get(technicianId);
    if (!r) rows.set(technicianId, (r = { technicianId, technician, jobsSubmitted: 0, photos: 0, firstTryPass: null, retakes: 0, sentBack: 0, firsts: 0, firstPassed: 0 }));
    return r;
  };
  for (const p of photos) {
    const r = row(p.technicianId, p.technician);
    r.photos++;
    if (!p.replacesId) {
      r.firsts++;
      if (p.status === 'PASSED') r.firstPassed++;
    } else if (!p.replacedWasSentBack) r.retakes++;
  }
  for (const d of decisions) row(d.technicianId, d.technician).sentBack++;
  for (const j of jobs) row(j.technicianId, j.technician).jobsSubmitted++;
  return [...rows.values()]
    .map(({ firsts, firstPassed, ...r }) => ({ ...r, firstTryPass: firsts ? firstPassed / firsts : null }))
    .sort((a, b) => b.jobsSubmitted - a.jobsSubmitted || b.photos - a.photos || a.technician.localeCompare(b.technician));
}

/** Steps retaken most (the technician's own retakes, not admin requests), most first. */
export function mostRetaken(photos: ReportPhoto[], limit = 5) {
  const counts = new Map<string, number>();
  for (const p of photos) if (p.replacesId && !p.replacedWasSentBack) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return [...counts.entries()]
    .map(([category, retakes]) => ({ category, retakes }))
    .sort((a, b) => b.retakes - a.retakes || a.category.localeCompare(b.category))
    .slice(0, limit);
}
