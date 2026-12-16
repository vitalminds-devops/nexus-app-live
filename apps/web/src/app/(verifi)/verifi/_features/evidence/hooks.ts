"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { jobRefetchInterval } from "../../_shared/live/polling";
import { keptRead } from "../../_shared/offline/kept";
import { profileKey } from "../../_shared/offline/profile";
import { queuedPhotos } from "../../_shared/offline/queue";
import { useVerifiUser } from "../../_shared/ui/verifi-context";
import { getJob, recheckPhoto, saveActivation, saveScenarios, startJob, submitJob, type Job } from "./api";

export const jobKey = (id: string) => ["verifi", "job", id];

/** The job page's data: kept on the phone, and polled every 12 s while a photo is being checked (§ 18). */
export function useJob(id: string) {
  const user = useVerifiUser();
  const userKey = profileKey(user.userId, user.tenantId);
  return useQuery({
    queryKey: jobKey(id),
    queryFn: () => keptRead(userKey, `job:${id}`, () => getJob(id)),
    networkMode: "offlineFirst",
    refetchInterval: (query) => jobRefetchInterval(query.state.data),
  });
}

/** This job's photos still on the phone (taken, not yet accepted by the server). */
export function useQueuedPhotos(jobId: string) {
  const user = useVerifiUser();
  const userKey = profileKey(user.userId, user.tenantId);
  return useQuery({
    queryKey: ["verifi", "queued", jobId],
    queryFn: async () => (await queuedPhotos(userKey)).filter((p) => p.jobId === jobId),
    networkMode: "always",
    refetchInterval: 5_000,
  });
}

/** An action that answers with the job page: its answer replaces the cached job. */
function useJobAction<A>(id: string, action: (job: Job, arg: A) => Promise<Job | unknown>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (arg: A) => {
      const job = cache.getQueryData<Job>(jobKey(id));
      if (!job) throw new Error("The job is not loaded.");
      return action(job, arg);
    },
    onSettled: () => cache.invalidateQueries({ queryKey: jobKey(id) }),
  });
}

export const useStart = (id: string) => useJobAction<void>(id, () => startJob(id));
export const useScenarios = (id: string) => useJobAction<Job["scenarios"]>(id, (job, s) => saveScenarios(id, job.revision, s as Required<Job["scenarios"]>));
export const useActivation = (id: string) =>
  useJobAction<Parameters<typeof saveActivation>[2]>(id, (job, details) => saveActivation(id, job.revision, details));
export const useRecheck = (id: string) => useJobAction<string>(id, (_, photoId) => recheckPhoto(photoId));
export const useSubmit = (id: string) => useJobAction<void>(id, () => submitJob(id));
