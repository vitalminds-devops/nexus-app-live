"use client";

import { useParams } from "next/navigation";
import { JobView } from "../../_features/evidence";

// Client page: job data is never fetched on the server, so a job cached on the phone opens without signal (guide 9.1).
export default function VerifiJobPage() {
  const { id } = useParams<{ id: string }>();
  return <JobView id={id} />;
}
