"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { CaptureView } from "../../../../_features/capture";

function Capture() {
  const { id, category } = useParams<{ id: string; category: string }>();
  const replaces = useSearchParams().get("replaces");
  return <CaptureView jobId={id} category={category} replacesId={replaces} />;
}

export default function VerifiCapturePage() {
  return (
    <Suspense>
      <Capture />
    </Suspense>
  );
}
