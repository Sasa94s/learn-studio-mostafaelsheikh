"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { describeCaptureError, screenRequest, type RecordingOptions } from "@/lib/recording/session";

export interface ScreenTest {
  state: "off" | "opening" | "on";
  stream: MediaStream | null;
  error: string | null;
  open(): void;
  close(): void;
  /** A copy of what is shared, for a recording to carry on with, so a browser does not ask again. null when nothing is. */
  take(): MediaStream | null;
}

const OFF = { state: "off", stream: null, error: null } as const;
const stop = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

/**
 * Shares the screen to see it before recording; nothing is saved. `choose` tells the Mac app which screen or window,
 * named by `source`: there a new choice is shown at once. A browser asks with its own picker, so there a change closes the test.
 */
export function useScreenTest(options: Pick<RecordingOptions, "screen" | "systemAudio" | "fps">, source: string | null, choose?: () => Promise<unknown>): ScreenTest {
  const { screen, systemAudio, fps } = options;
  const [now, setNow] = useState<{ state: ScreenTest["state"]; stream: MediaStream | null; error: string | null }>(OFF);
  const shared = useRef<MediaStream | null>(null);
  const turn = useRef(0);
  const ask = useRef(choose);
  ask.current = choose;
  const wanted = useRef(false);

  const close = useCallback(() => {
    turn.current++;
    wanted.current = false;
    stop(shared.current);
    shared.current = null;
    setNow(OFF);
  }, []);

  const open = useCallback(async () => {
    close();
    const mine = turn.current;
    wanted.current = true;
    setNow({ state: "opening", stream: null, error: null });
    try {
      if (ask.current) await ask.current();
      const stream = await navigator.mediaDevices.getDisplayMedia(screenRequest({ systemAudio, fps }) as DisplayMediaStreamOptions);
      if (turn.current !== mine) return stop(stream);
      // Stop sharing in the browser, or the window was closed.
      stream.getVideoTracks()[0]?.addEventListener("ended", () => turn.current === mine && close());
      shared.current = stream;
      setNow({ state: "on", stream, error: null });
    } catch (err) {
      if (turn.current !== mine) return;
      wanted.current = false;
      setNow({ state: "off", stream: null, error: describeCaptureError(err, "Screen") });
    }
  }, [close, systemAudio, fps]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    if (screen && wanted.current && ask.current) void open();
    else close();
  }, [screen, source, open, close]);
  useEffect(() => close, [close]);

  const take = useCallback(() => (shared.current?.getVideoTracks()[0]?.readyState === "live" ? shared.current.clone() : null), []);
  return { ...now, open: () => void open(), close, take };
}
