"use client";

import { useParams } from "next/navigation";
import { SarView } from "../../../_features/sar";

export default function VerifiSarPage() {
  const { id } = useParams<{ id: string }>();
  return <SarView id={id} />;
}
