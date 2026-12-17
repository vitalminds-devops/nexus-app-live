"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraState = "starting" | "ready" | "unavailable";

/** The rear camera (or the front one after Flip), guide 9.4. No gallery: photos come only from the live camera. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [state, setState] = useState<CameraState>("starting");

  useEffect(() => {
    let stream: MediaStream | undefined;
    let current = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then(async (s) => {
        stream = s;
        if (!current || !video.current) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
        setState("ready");
      })
      .catch(() => current && setState("unavailable"));
    if (!navigator.mediaDevices) queueMicrotask(() => setState("unavailable"));
    return () => {
      current = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  const flip = useCallback(() => {
    setState("starting");
    setFacing((f) => (f === "environment" ? "user" : "environment"));
  }, []);
  return { video, state, flip };
}

export type Fix = { latitude: number; longitude: number; accuracy: number; at: number };
export type LocationState = "locating" | "ready" | "no-fix" | "denied" | "unsupported";

// Guide 9.4: a fix older than 2 minutes is refreshed at the shutter; with no fix in 10 s the photo is taken without one.
const STALE_MS = 2 * 60_000;
const WAIT_MS = 10_000;

const read = (): Promise<Fix> =>
  new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() }),
      reject,
      { enableHighAccuracy: true, timeout: WAIT_MS, maximumAge: 0 },
    ),
  );

/** Location is required (guide 9.4): when it's refused, the shutter stays off with instructions. */
export function useLocation() {
  const [state, setState] = useState<LocationState>("locating");
  const fix = useRef<Fix | null>(null);

  useEffect(() => {
    if (!("geolocation" in navigator)) return queueMicrotask(() => setState("unsupported"));
    let current = true;
    read()
      .then((f) => {
        fix.current = f;
        if (current) setState("ready");
      })
      .catch((e: GeolocationPositionError) => current && setState(e.code === e.PERMISSION_DENIED ? "denied" : "no-fix"));
    return () => {
      current = false;
    };
  }, []);

  /** The position for the shutter: the last fix if fresh, else a new one, else none after 10 s. */
  const fresh = useCallback(async (): Promise<Fix | null> => {
    if (fix.current && Date.now() - fix.current.at < STALE_MS) return fix.current;
    try {
      fix.current = await read();
      setState("ready");
    } catch {
      // Taken without a position: the server flags it (captureLocation) and asks for a retake with location on.
    }
    return fix.current && Date.now() - fix.current.at < STALE_MS ? fix.current : null;
  }, []);
  return { state, fresh };
}
