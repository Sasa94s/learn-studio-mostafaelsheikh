"use client";

import { useEffect, useMemo, useState } from "react";
import type { StudioUser, UserRole } from "@/types/auth";
import { DEMO_USERS } from "@/lib/auth";
import { FastApiRepository, getDemoRepository, type StudioRepository } from "@/lib/storage";
import { readAuthEnv, resolveAuthMode, type AuthMode } from "./authMode";

export type SessionStatus = "loading" | "signed-out" | "unverified" | "disabled" | "ready";

export interface StudioSession {
  mode: AuthMode | "disabled";
  status: SessionStatus;
  user: StudioUser | null;
  repo: StudioRepository | null;
  /** Why sign-in is unavailable or failed. */
  message: string | null;
  /** Demo mode only. */
  switchRole: ((role: UserRole) => void) | null;
  signOut: () => Promise<void>;
  setUser: (user: StudioUser | null) => void;
  setMessage: (message: string | null) => void;
}

export function useStudioSession(): StudioSession {
  const [decision, setDecision] = useState<ReturnType<typeof resolveAuthMode> | null>(null);
  const [user, setUser] = useState<StudioUser | null>(null);
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [firestoreRepo, setFirestoreRepo] = useState<StudioRepository | null>(null);

  // The host name matters for the demo allowlist, so decide in the browser.
  useEffect(() => {
    setDecision(resolveAuthMode(readAuthEnv(), window.location.hostname));
  }, []);

  const mode = decision?.mode ?? "disabled";

  useEffect(() => {
    if (!decision) return;
    if (decision.mode === "disabled") {
      setStatus("disabled");
      setMessage(decision.reason ?? null);
      return;
    }
    if (decision.mode === "demo") {
      setUser(DEMO_USERS.owner);
      setStatus("ready");
      return;
    }
    if (decision.mode === "oidc") {
      let live = true;
      import("./oidcClient").then(({ fetchSessionUser }) =>
        fetchSessionUser().then((u) => {
          if (!live) return;
          setUser(u);
          setStatus(u ? "ready" : "signed-out");
        })
      );
      return () => {
        live = false;
      };
    }
    // Firebase: load the SDK only in this mode.
    let unsubscribe = () => {};
    let live = true;
    import("./firebaseClient").then(async (fb) => {
      if (!live) return;
      if (!fb.isFirebaseConfigured()) {
        setStatus("disabled");
        setMessage("Firebase is not configured. Set the NEXT_PUBLIC_FIREBASE_* variables.");
        return;
      }
      const { FirestoreRepository } = await import("./firestoreRepository");
      unsubscribe = fb.watchStudioUser((u, state) => {
        setUser(u);
        const services = fb.getFirebaseServices();
        setFirestoreRepo(u && services ? new FirestoreRepository(services.db, u) : null);
        setStatus(state === "signed-in" ? "ready" : state);
      });
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [decision]);

  const repo = useMemo<StudioRepository | null>(() => {
    if (!user) return null;
    if (mode === "demo") return getDemoRepository(user);
    if (mode === "oidc") return new FastApiRepository();
    if (mode === "firebase") return firestoreRepo;
    return null;
  }, [mode, user, firestoreRepo]);

  const signOut = async () => {
    if (mode === "firebase") await (await import("./firebaseClient")).signOutFirebase();
    if (mode === "oidc") await (await import("./oidcClient")).signOutOidc();
    if (mode !== "demo") {
      setUser(null);
      setStatus("signed-out");
    }
  };

  return {
    mode,
    status,
    user,
    repo,
    message,
    switchRole: mode === "demo" ? (role) => setUser(DEMO_USERS[role]) : null,
    signOut,
    setUser: (u) => {
      setUser(u);
      setStatus(u ? "ready" : "signed-out");
    },
    setMessage,
  };
}
