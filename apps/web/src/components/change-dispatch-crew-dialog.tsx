"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Field } from "@/components/customer-form";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoadError } from "@/components/warehouse/list-parts";
import { api } from "@/lib/api";
import { fullName } from "@/lib/format";
import type { Crew, DispatchAttempt } from "@/lib/types";

export function ChangeDispatchCrewDialog({ jobOrderId, tenantId, attempt, onClose }: {
  jobOrderId: string;
  tenantId: string;
  /** The open attempt: only its id and current crew are read, so a board row passes the same shape. */
  attempt: Pick<DispatchAttempt, "id"> & { crew: { id: string } | null };
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [crewId, setCrewId] = useState(attempt.crew?.id ?? "");
  const crews = useQuery({ queryKey: ["crews"], queryFn: () => api<Crew[]>("GET", "/crews") });
  const eligible = crews.data?.filter((crew) => crew.tenantId === tenantId && crew.isActive && crew.leader);
  const selected = eligible?.find((crew) => crew.id === crewId);
  const save = useMutation({
    mutationFn: (id: string) => api("PUT", `/job-orders/${jobOrderId}/dispatch`, { crewId: id, expectedDispatchId: attempt.id }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["job-order", jobOrderId] });
      void qc.invalidateQueries({ queryKey: ["dispatches"] });
      onClose();
    },
  });
  const canSave = selected && selected.id !== attempt.crew?.id && !crews.isError && !save.isPending;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change crew</DialogTitle>
          <DialogDescription>Choose the crew for this dispatch attempt.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          if (canSave) save.mutate(selected.id);
        }}>
          {save.isError && <Alert variant="destructive"><AlertDescription>{save.error.message}</AlertDescription></Alert>}
          {crews.isError ? (
            <LoadError error={crews.error} onRetry={() => void crews.refetch()} />
          ) : (
            <Field label="Crew" htmlFor="change-dispatch-crew">
              <NativeSelect id="change-dispatch-crew" value={selected?.id ?? ""} required disabled={crews.isPending || save.isPending} className="w-full!" onChange={(event) => setCrewId(event.target.value)}>
                <NativeSelectOption value="" disabled>{crews.isPending ? "Loading crews…" : "Choose a crew"}</NativeSelectOption>
                {eligible?.map((crew) => <NativeSelectOption key={crew.id} value={crew.id}>{crew.name}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
          )}
          {selected && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt>Leader</dt><dd>{fullName(selected.leader)}</dd>
              <dt>Driver</dt><dd>{selected.driver ? fullName(selected.driver) : "None"}</dd>
              <dt>Members</dt><dd>{selected.members.map(({ user }) => fullName(user)).join(", ") || "None"}</dd>
            </dl>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!canSave}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
