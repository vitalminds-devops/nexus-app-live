"use client";

import { useParams } from "next/navigation";
import { AdminView } from "../../_features/admin";

export default function VerifiAdminPage() {
  const { section } = useParams<{ section?: string[] }>();
  return <AdminView section={section?.[0] ?? ""} />;
}
