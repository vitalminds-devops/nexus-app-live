"use client";

import type { Module, Role } from "@nexus/shared";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as client from "./api";

export interface Me {
  id: string;
  tenantId: string | null;
  role: Role;
  email: string | null;
  username: string | null;
  firstName: string;
  lastName: string;
  mustChangePassword: boolean;
  tenant: { id: string; name: string; primaryColor: string | null; logoFileId: string | null; timezone: string } | null;
  restrictedModules: Module[];
}

type Session =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; me: Me };

interface SessionApi {
  session: Session;
  /** The tenant screens act on: the user's own, or the one a SUPER_ADMIN picked (0004). */
  tenantId: string | null;
  setTenantId(id: string | null): void;
  login(login: string, password: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  logoutStatus: "idle" | "pending" | "failed";
  logout(): Promise<void>;
  /** Reloads `me`, e.g. after the user's own tenant (name, colour, timezone) changed. */
  refreshMe(): Promise<void>;
}

const SessionContext = createContext<SessionApi | null>(null);

/** Restores the session from the refresh cookie on load (0005), then keeps `me` for the shell. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [pickedTenant, setPickedTenant] = useState<string | null>(null);
  const [logoutStatus, setLogoutStatus] = useState<SessionApi["logoutStatus"]>("idle");
  const queryClient = useQueryClient();

  const loadMe = useCallback(async () => {
    setSession({ status: "authenticated", me: await client.api<Me>("GET", "/auth/me") });
  }, []);

  useEffect(() => {
    client
      .refreshSession()
      .then((ok) => (ok ? loadMe() : setSession({ status: "anonymous" })))
      .catch(() => setSession({ status: "anonymous" }));
  }, [loadMe]);

  const value = useMemo<SessionApi>(
    () => ({
      session,
      tenantId: session.status === "authenticated" ? (session.me.tenantId ?? pickedTenant) : null,
      setTenantId: setPickedTenant,
      login: async (login, password) => {
        await client.login(login, password);
        await loadMe();
      },
      changePassword: async (current, next) => {
        await client.changePassword(current, next);
        await loadMe();
      },
      refreshMe: async () => {
        const me = await client.api<Me>("GET", "/auth/me");
        setSession((current) => current.status === "authenticated" && current.me.id === me.id
          ? { status: "authenticated", me }
          : current);
      },
      logoutStatus,
      logout: async () => {
        setLogoutStatus("pending");
        try {
          await client.logout();
        } catch {
          setLogoutStatus("failed");
          return;
        }
        // Cached data belongs to the user who signed out.
        queryClient.clear();
        setPickedTenant(null);
        setSession({ status: "anonymous" });
        setLogoutStatus("idle");
      },
    }),
    [session, loadMe, logoutStatus, pickedTenant, queryClient],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

/** The signed-in user; only for components rendered under the (app) layout, which guarantees one. */
export function useMe(): Me {
  const { session } = useSession();
  if (session.status !== "authenticated") throw new Error("useMe without a session");
  return session.me;
}
