"use client";

import type { Module, Role } from "@nexus/shared";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as client from "./api";
import { userKeyOf } from "./offline/db";
import { fieldProfile, forgetFieldUser, rememberFieldProfile, SIGNED_OUT_AT_KEY } from "./offline/profile";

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
  // `offline`: the server couldn't be asked, so this may still be a signed-in user without signal (0013 Q0013-3).
  | { status: "anonymous"; offline?: boolean }
  /**
   * No signal, but a technician's profile saved on this phone (0013 § 20): only /today opens, with what it saved. The
   * server still checks every request; nothing is sent until the session is back.
   */
  | { status: "offline"; me: Me }
  | { status: "authenticated"; me: Me };

/** localStorage key holding when this browser last signed out; offline areas stop trusting what they cached before it. */
export { SIGNED_OUT_AT_KEY };

interface SessionApi {
  session: Session;
  /** The tenant screens act on: the user's own, or the one a SUPER_ADMIN picked (0004). */
  tenantId: string | null;
  setTenantId(id: string | null): void;
  login(login: string, password: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  logoutStatus: "idle" | "pending" | "failed";
  logout(): Promise<void>;
  /** Tries the refresh cookie again, e.g. when signal returns after an offline start. */
  restore(): Promise<void>;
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
    const me = await client.api<Me>("GET", "/auth/me");
    setSession({ status: "authenticated", me });
    void rememberFieldProfile(me);
  }, []);

  /** Without signal: a technician's saved profile opens /today offline; anyone else is signed out until signal returns. */
  const offline = useCallback(async () => {
    const profile = await fieldProfile();
    setSession(
      profile
        ? {
            status: "offline",
            me: {
              id: profile.userId,
              tenantId: profile.tenantId,
              role: profile.role,
              email: null,
              username: null,
              firstName: profile.firstName,
              lastName: profile.lastName,
              mustChangePassword: false,
              tenant: { ...profile.tenant, primaryColor: null, logoFileId: null },
              restrictedModules: [],
            },
          }
        : { status: "anonymous", offline: true },
    );
  }, []);

  const restore = useCallback(
    () =>
      client
        .refreshSessionOutcome()
        .then((outcome) => (outcome === "ok" ? loadMe() : outcome === "unavailable" ? offline() : setSession({ status: "anonymous" })))
        // `me` failed after a good refresh: only the server refusing it means signed out.
        .catch((e: unknown) => (e instanceof client.ApiError && (e.status === 401 || e.status === 403) ? setSession({ status: "anonymous" }) : offline())),
    [loadMe, offline],
  );

  useEffect(() => {
    void restore();
  }, [restore]);

  const value = useMemo<SessionApi>(
    () => ({
      session,
      tenantId: session.status === "authenticated" || session.status === "offline" ? (session.me.tenantId ?? pickedTenant) : null,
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
      restore,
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
        try {
          localStorage.setItem(SIGNED_OUT_AT_KEY, String(Date.now()));
        } catch {
          // Storage blocked: nothing offline could have been cached either.
        }
        // What this phone saved for the Today page goes too; queued SAR saves stay for their owner (0013 § 20).
        if (session.status === "authenticated") await forgetFieldUser(userKeyOf(session.me.id, session.me.tenantId)).catch(() => undefined);
        setPickedTenant(null);
        setSession({ status: "anonymous" });
        setLogoutStatus("idle");
      },
    }),
    [session, loadMe, restore, logoutStatus, pickedTenant, queryClient],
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
  if (session.status !== "authenticated" && session.status !== "offline") throw new Error("useMe without a session");
  return session.me;
}
