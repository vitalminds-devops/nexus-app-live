"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createDetector, normaliseSerial } from "../../../_shared/device/serial-scan";
import { useT } from "../../../_shared/ui/verifi-context";

const SCAN_EVERY_MS = 250;

/** Scans a serial label with the rear camera and hands back the normalised value. The reader loads only when opened. */
export function SerialScanner({ label, open, onClose, onScan }: { label: string; open: boolean; onClose: () => void; onScan: (serial: string) => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let current = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const detector = await createDetector();
        if (!current || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play().catch(() => undefined);
        timer = setInterval(async () => {
          const frame = video.current;
          if (!frame?.videoWidth) return;
          const [code] = await detector.detect(frame).catch(() => []);
          const serial = code && normaliseSerial(code.rawValue);
          if (serial && current) {
            current = false;
            onScan(serial);
          }
        }, SCAN_EVERY_MS);
      } catch {
        if (current) setFailed(true);
      }
    })();
    return () => {
      current = false;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      setFailed(false);
    };
  }, [open, onScan]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="verifi-area">
        <DialogHeader>
          <DialogTitle>Scan {label.toLowerCase()}</DialogTitle>
          <DialogDescription>Point the camera at the barcode on the label. You can still type the serial instead.</DialogDescription>
        </DialogHeader>
        {failed ? (
          <p role="alert" className="text-sm text-destructive">{t("capture.cameraUnavailable")}</p>
        ) : (
          <video ref={video} playsInline muted aria-label={`Scanning ${label.toLowerCase()}`} className="aspect-[4/3] w-full rounded-lg bg-black object-cover" />
        )}
        <Button variant="outline" className="h-11" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
