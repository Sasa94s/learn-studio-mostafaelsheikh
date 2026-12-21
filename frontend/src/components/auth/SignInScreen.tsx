"use client";

import React, { useEffect, useRef, useState } from "react";
import type { StudioSession } from "@/lib/session/useStudioSession";
import { RoleLensMark } from "@/components/brand/RoleLensMark";

export function SignInScreen({ session }: { session: StudioSession }) {
  const googleButton = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const { mode, status, message, setUser, setMessage } = session;

  useEffect(() => {
    if (mode !== "oidc" || status !== "signed-out" || !googleButton.current) return;
    const el = googleButton.current;
    import("@/lib/session/oidcClient").then(({ renderGoogleButton }) =>
      renderGoogleButton(el, (u) => setUser(u), (msg) => setMessage(msg))
    );
    // setUser/setMessage are recreated each render; the button only needs rendering once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, status]);

  const firebaseSignIn = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await (await import("@/lib/session/firebaseClient")).signInWithGoogle();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ground px-4 text-ink">
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-md border border-edge bg-ground">
          <RoleLensMark lens="all" size={40} />
        </div>
        <h1 className="mt-4 text-lg font-bold">
          Mostafa ElSheikh <span className="text-accent">|</span> <span className="text-accent">Learn Studio</span>
        </h1>

        {status === "loading" && <p className="mt-4 text-sm text-ink-muted">Checking your session…</p>}

        {status === "disabled" && (
          <p role="alert" className="mt-4 text-sm text-ink-body">
            Sign-in is not available. {message}
          </p>
        )}

        {status === "unverified" && (
          <p role="alert" className="mt-4 text-sm text-ink-body">
            This Google account has no verified email, so it can&apos;t sign in.
          </p>
        )}

        {(status === "signed-out" || status === "unverified") && mode === "firebase" && (
          <button
            type="button"
            disabled={busy}
            onClick={firebaseSignIn}
            className="mt-5 w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-60"
          >
            {busy ? "Opening Google…" : "Sign in with Google"}
          </button>
        )}

        {status === "signed-out" && mode === "oidc" && <div ref={googleButton} className="mt-5 flex justify-center" />}

        {message && status !== "disabled" && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
