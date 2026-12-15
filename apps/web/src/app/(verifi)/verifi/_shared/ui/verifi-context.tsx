"use client";

import type { Role } from "@nexus/verifi-shared";
import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import { LOCALE_KEY, savedLocale, translate, type Locale } from "../i18n";

/** Who is using the area: from the session online, from the phone's saved profile offline (0013 Q0013-3). */
export interface VerifiUser {
  userId: string;
  tenantId: string | null;
  name: string;
  role: Role;
  /** Opened without signal from the saved profile: nothing can be sent until the session is back. */
  offline: boolean;
}

const VerifiContext = createContext<VerifiUser | null>(null);
export const VerifiUserProvider = VerifiContext.Provider;

/** The area's user; only under the VeriFi layout, which renders pages only once it has one. */
export function useVerifiUser(): VerifiUser {
  const user = useContext(VerifiContext);
  if (!user) throw new Error("useVerifiUser outside the VeriFi area");
  return user;
}

const subscribeLocale = (onChange: () => void) => {
  const listener = (e: StorageEvent) => e.key === LOCALE_KEY && onChange();
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
};

/** `t(key, params)` in the phone's language; the server render is always English. */
export function useT() {
  const locale = useSyncExternalStore<Locale>(subscribeLocale, savedLocale, () => "en");
  return useCallback((key: string, params?: Record<string, string | number>) => translate(locale, key, params), [locale]);
}

const subscribeOnline = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

/** The browser's own idea of the connection; a request can still fail while it says online. */
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
