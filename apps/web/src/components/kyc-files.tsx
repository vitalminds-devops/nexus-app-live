"use client";

import { KYC_KIND_LABEL, KYC_KINDS, type KycKind } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Download, Trash2, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, downloadFile } from "@/lib/api";
import { date } from "@/lib/format";
import { can } from "@/lib/nav";
import { useMe } from "@/lib/session";
import type { FileMeta } from "@/lib/types";

export const kycKey = (customerId: string) => ["kyc", customerId];

export function useKycFiles(customerId: string, enabled = true) {
  return useQuery({ queryKey: kycKey(customerId), queryFn: () => api<FileMeta[]>("GET", `/customers/${customerId}/kyc-files`), enabled });
}

/**
 * KYC documents of a customer (0006): JPEG, PNG or PDF, checked on the server from the bytes.
 * `required` turns the list into a checklist (a plan's requiredKycKinds, used by close deal).
 */
export function KycFiles({ customerId, required }: { customerId: string; required?: KycKind[] }) {
  const me = useMe();
  const qc = useQueryClient();
  const files = useKycFiles(customerId);
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<KycKind | null>(null);
  const [removing, setRemoving] = useState<FileMeta | null>(null);
  // Where focus goes after the confirmation: the Remove button, or the kind's Upload button once the file is gone.
  const removeOpener = useRef<{ button: HTMLButtonElement; kind: string } | null>(null);
  // Focus fallback while the list is replaced by an error or skeleton; useId keeps two lists' ids apart.
  const region = useRef<HTMLDivElement>(null);
  const uid = useId();

  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: KycKind; file: File }) => {
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", file);
      return api<FileMeta>("POST", `/customers/${customerId}/kyc-files`, body);
    },
    onSuccess: () => {
      toast.success("File uploaded");
      void qc.invalidateQueries({ queryKey: kycKey(customerId) });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Upload failed"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api("DELETE", `/customers/${customerId}/kyc-files/${id}`),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: kycKey(customerId) });
      setRemoving(null);
    },
  });

  const canUpload = can(me, "KYC_FILES", "C");
  const canRemove = can(me, "KYC_FILES", "U");
  const kinds = required ?? KYC_KINDS;
  const pick = (k: KycKind) => {
    setKind(k);
    input.current?.click();
  };

  return (
    // The file input and the removal confirmation stay mounted while the list reloads or fails.
    <div ref={region} tabIndex={-1} className="space-y-2 outline-none">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && kind) upload.mutate({ kind, file });
          e.target.value = "";
        }}
      />
      {files.isError && (
        <Alert variant="destructive">
          <AlertTitle>Could not load the KYC documents</AlertTitle>
          <AlertDescription>
            <p>{files.error.message}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => {
              region.current?.focus();
              void files.refetch();
            }}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {files.isPending && (
        <>
          <p role="status" className="sr-only">Loading KYC documents</p>
          {kinds.map((k) => <Skeleton key={k} className="h-14 w-full" />)}
        </>
      )}
      {files.isSuccess && kinds.map((k) => {
        const present = files.data.filter((f) => f.kind === k);
        return (
          <div key={k} className="rounded-lg border p-3">
            <div className="flex items-center gap-2">
              {required &&
                (present.length ? (
                  <CheckCircle2 className="size-4 text-success" aria-label="Uploaded" />
                ) : (
                  <Circle className="size-4 text-muted-foreground" aria-label="Missing" />
                ))}
              <span className="flex-1 text-sm font-medium">{KYC_KIND_LABEL[k]}</span>
              {canUpload && (
                <Button id={`${uid}-upload-${k}`} variant="outline" size="sm" onClick={() => pick(k)} disabled={upload.isPending}>
                  <Upload /> Upload
                </Button>
              )}
            </div>
            {present.map((f) => (
              <div key={f.id} className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">{f.originalName}</span>
                <span className="shrink-0 text-xs">{date(f.createdAt)}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`Download ${f.originalName}`}
                  onClick={() => downloadFile(`/customers/${customerId}/kyc-files/${f.id}`, f.originalName).catch(() => toast.error("Download failed"))}
                >
                  <Download />
                </Button>
                {canRemove && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={`Remove ${f.originalName}`}
                    onClick={(event) => {
                      removeOpener.current = { button: event.currentTarget, kind: f.kind };
                      remove.reset();
                      setRemoving(f);
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            ))}
          </div>
        );
      })}
      {/* Removal hides the document from staff (soft delete, 0006) and there is no restore screen, so it is confirmed. */}
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = removeOpener.current;
            (opener?.button.isConnected ? opener.button : document.getElementById(`${uid}-upload-${opener?.kind}`) ?? region.current)?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.originalName}?</AlertDialogTitle>
            <AlertDialogDescription>
              The {removing && KYC_KIND_LABEL[removing.kind as KycKind]} document is removed from this customer. Upload it again if it is still needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {remove.isError && (
            <Alert variant="destructive">
              <AlertDescription>{remove.error instanceof ApiError ? remove.error.message : "Could not remove the file."}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>
              {remove.isPending ? "Removing…" : "Remove"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
