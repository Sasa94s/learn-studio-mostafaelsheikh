"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDesktopBridge, type DesktopSocialBridge, type SocialCalls } from "@/lib/desktop";
import type { LiveLibrary, SocialSnapshot } from "@/types/social";

const LIBRARY_METHODS: (keyof SocialCalls)[] = ["library", "libraryRead", "libraryUpdate", "libraryRemove"];

/** Electron puts its own words in front of an error from the main process. */
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "");

/** The Mac app's social service. `available` is false on the website, where posts can only be written. */
export function useSocial() {
  const bridge = useRef<DesktopSocialBridge | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null);
  const [library, setLibrary] = useState<LiveLibrary>({});
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  /** Runs a call; `label` marks it as busy. Resolves with whether it worked; `error` says why not. */
  const call = useCallback(async <K extends keyof SocialCalls>(label: string, method: K, ...args: Parameters<SocialCalls[K]>): Promise<boolean> => {
    if (!bridge.current) return false;
    setBusy((b) => new Set(b).add(label));
    setError(null);
    try {
      const result = await bridge.current.call(method, ...args);
      if (LIBRARY_METHODS.includes(method)) setLibrary(result as LiveLibrary);
      else setSnapshot(result as SocialSnapshot);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(label);
        return next;
      });
    }
  }, []);

  /** Asks for an answer that is not part of what the page keeps, such as a post's comments. */
  const ask = useCallback(async <K extends "comments" | "reply" | "likeComment" | "playlists" | "createPlaylist">(method: K, ...args: Parameters<SocialCalls[K]>): Promise<ReturnType<SocialCalls[K]>> => {
    if (!bridge.current) throw new Error("This works in the Mac app.");
    try {
      return await bridge.current.call(method, ...args);
    } catch (e) {
      throw new Error(errorText(e));
    }
  }, []);

  useEffect(() => {
    const social = getDesktopBridge()?.social ?? null;
    bridge.current = social;
    setAvailable(!!social);
    if (!social) return;
    const refresh = () => void social.call("snapshot").then(setSnapshot, () => undefined);
    void call("start", "snapshot");
    void call("start-library", "library");
    return social.onChange(refresh);
  }, [call]);

  return { available, snapshot, library, busy, error, setError, call, ask };
}

export type Social = ReturnType<typeof useSocial>;
