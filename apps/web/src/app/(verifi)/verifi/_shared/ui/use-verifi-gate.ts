"use client";

import type { Role } from "@nexus/verifi-shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { can } from "@/lib/nav";
import { useSession, type Me } from "@/lib/session";
import { offlineProfile, forgetUser, lastProfile, profileKey, rememberProfile } from "../offline/profile";
import type { VerifiUser } from "./verifi-context";

export type Gate =
  | { state: "loading" }
  | { state: "ready"; user: VerifiUser }
  /** Offline, and this phone has no profile it may use. */
  | { state: "no-profile" };

/** Admin roles review everything (A); technicians work their own jobs (R own). The API checks every request regardless. */
export const verifiRole = (me: Me): Role | null => (can(me, "VERIFI", "A") ? "ADMIN" : can(me, "VERIFI", "R") ? "TECHNICIAN" : null);

/** The area's gate (guide 9.1): pages render only for a VeriFi user, online or from the phone's saved profile. */
export function useVerifiGate(): Gate {
  const { session, restore } = useSession();
  const router = useRouter();
  const [gate, setGate] = useState<Gate>({ state: "loading" });

  useEffect(() => {
    let current = true;
    const show = (next: Gate) => current && setGate(next);

    async function decide() {
      if (session.status === "loading") return show({ state: "loading" });
      if (session.status === "anonymous" || session.status === "offline") {
        // No signal (Nexus may already hold a technician's offline profile for /today): VeriFi opens with its own.
        if (session.status === "offline" || session.offline) {
          const profile = await offlineProfile();
          return show(profile ? { state: "ready", user: { ...profile, offline: true } } : { state: "no-profile" });
        }
        // The server refused the session (only a real 401/403 gets here): sign in again.
        await forgetUser();
        return router.replace("/login");
      }
      const { me } = session;
      if (me.mustChangePassword) return router.replace("/change-password");
      const role = verifiRole(me);
      // Not a VeriFi user: Nexus's landing page sends them where they belong.
      if (!role) return router.replace("/");

      const user = { userId: me.id, tenantId: me.tenantId, name: `${me.firstName} ${me.lastName}`, role };
      const previous = await lastProfile();
      // Another user's saved jobs go; their unsent photos stay under their key, hidden and unsent, until they're back.
      if (previous && previous.key !== profileKey(me.id, me.tenantId)) await forgetUser();
      await rememberProfile(user);
      show({ state: "ready", user: { ...user, offline: false } });
    }

    void decide();
    return () => {
      current = false;
    };
  }, [session, router]);

  // Opened without signal: try the refresh cookie again as soon as the phone is back online.
  const offline = session.status === "offline" || (session.status === "anonymous" && !!session.offline);
  useEffect(() => {
    if (!offline) return;
    const retry = () => void restore();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [offline, restore]);

  return gate;
}
