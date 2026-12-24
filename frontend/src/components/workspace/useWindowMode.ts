"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { enterFullScreen, leaveFullScreen, onFullScreenEnd } from "./fullScreen";
import type { WindowMode } from "./WindowButtons";

/** The size a dialog shows at. Leaving full screen puts back the size it had before. */
export function useWindowMode(): [WindowMode, (mode: WindowMode) => void] {
  const [mode, setMode] = useState<WindowMode>("normal");
  const now = useRef(mode);
  now.current = mode;
  const before = useRef<WindowMode>("normal");
  const entered = useRef(false);

  const change = useCallback((next: WindowMode) => {
    const from = now.current;
    if (next === from) return;
    if (next === "full") {
      before.current = from === "max" ? "max" : "normal";
      entered.current = enterFullScreen();
    } else if (from === "full") {
      if (entered.current) leaveFullScreen();
      entered.current = false;
      if (next === "normal") next = before.current;
    }
    setMode(next);
  }, []);

  useEffect(() => {
    const stop = onFullScreenEnd(() => {
      entered.current = false;
      if (now.current === "full") setMode(before.current);
    });
    return () => {
      stop();
      if (entered.current) leaveFullScreen();
    };
  }, []);

  return [mode, change];
}
