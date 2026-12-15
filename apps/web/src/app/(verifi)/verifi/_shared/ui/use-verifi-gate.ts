"use client";

import type { Role } from "@nexus/verifi-shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { can } from "@/lib/nav";
import { useSession, type Me } from "@/lib/session";
import { offlineProfile, forgetUser, lastProfile, profileKey, rememberProfile } from "../offline/profile";
import { discardOthersPhotos, othersPhotos } from "../offline/queue";
import type { VerifiUser } from "./verifi-context";

export type Gate =
  | { state: "loading" }
  | { state: "ready"; user: VerifiUser }
  /** Offline, and this phone has no profile it may use. */
  | { state: "no-profile" }
  /** Someone else's unsent photos are on the phone: the new user decides (0013 Q0013-3: warn before clearing). */
  | { state: "switch"; previousName: string; unsent: number; proceed(): Promise<void>; signOut(): void };

/** Admin roles review everything (A); technicians work their own jobs (R own). The API checks every request regardless. */
export const verifiRole = (me: Me): Role | null => (can(me, "VERIFI", "A") ? "ADMIN" : can(me, "VERIFI", "R") ? "TECHNICIAN" : null);

/** The area's gate (guide 9.1): pages render only for a VeriFi user, online or from the phone's saved profile. */
export function useVerifiGate(): Gate {
  const { session, restore, logout } = useSession();
  const router = useRouter();
  const [gate, setGate] = useState<Gate>({ state: "loading" });
  const signOut = useRef(logout);
  useEffect(() => {
    signOut.current = logout;
  }, [logout]);

  useEffect(() => {
    let current = true;
    const show = (next: Gate) => current && setGate(next);

    async function decide() {
      if (session.status === "loading") return show({ state: "loading" });
      if (session.status === "anonymous") {
        if (session.offline) {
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
      const key = profileKey(me.id, me.tenantId);
      const enter = async () => {
        await rememberProfile(user);
        show({ state: "ready", user: { ...user, offline: false } });
      };
      const previous = await lastProfile();
      // Another user's saved jobs belong to them; their unsent photos are only deleted once this user agrees.
      if (previous && previous.key !== key) await forgetUser();
      const others = await othersPhotos(key);
      if (!others.length) return enter();
      show({
        state: "switch",
        previousName: others[0].userName,
        unsent: others.length,
        proceed: async () => {
          await discardOthersPhotos(key);
          await enter();
        },
        signOut: () => void signOut.current(),
      });
    }

    void decide();
    return () => {
      current = false;
    };
  }, [session, router]);

  // Opened without signal: try the refresh cookie again as soon as the phone is back online.
  const offline = session.status === "anonymous" && session.offline;
  useEffect(() => {
    if (!offline) return;
    const retry = () => void restore();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [offline, restore]);

  return gate;
}
