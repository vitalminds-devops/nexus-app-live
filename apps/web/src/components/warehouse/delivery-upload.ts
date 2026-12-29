"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";

/** Hint for the picker only; the API checks the bytes (files/sniff.ts DOCUMENTS) and its message is shown on refusal. */
export const DELIVERY_ACCEPT = ".jpg,.jpeg,.png,.pdf,.xlsx,.xls,.docx,.csv";

/** Attaches a document to a delivery, from its row (list) or its Documents tab (detail). */
export function useDeliveryUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => {
      const body = new FormData();
      body.set("file", file);
      return api("POST", `/deliveries/${id}/files`, body);
    },
    onSuccess: (_, { id }) => {
      toast.success("File uploaded");
      void qc.invalidateQueries({ queryKey: [`/deliveries/${id}`] });
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "Upload failed"),
  });
}
