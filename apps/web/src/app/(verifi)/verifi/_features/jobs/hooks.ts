"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { listQueryOptions } from "../../_shared/live/polling";
import { keptRead } from "../../_shared/offline/kept";
import { profileKey } from "../../_shared/offline/profile";
import { useVerifiUser } from "../../_shared/ui/verifi-context";
import { dispatches, openJob, type DispatchRow } from "./api";

/** A day's dispatches (default: the tenant's today), kept on the phone for working without signal. */
export function useDispatches(date?: string) {
  const user = useVerifiUser();
  const userKey = profileKey(user.userId, user.tenantId);
  return useQuery({
    queryKey: ["verifi", "dispatches", date ?? "today"],
    queryFn: () => keptRead(userKey, `dispatches:${date ?? "today"}`, () => dispatches(date)),
    networkMode: "offlineFirst",
    ...listQueryOptions,
  });
}

/** Goes to a dispatch's VeriFi job, opening it first when it has none yet (needs signal). */
export function useOpenJob() {
  const router = useRouter();
  return useMutation({
    mutationFn: async (row: DispatchRow) => row.verifiJob?.id ?? (await openJob(row.jobOrder.id)).id,
    onSuccess: (id) => router.push(`/verifi/jobs/${id}`),
  });
}
