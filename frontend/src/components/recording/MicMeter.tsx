"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Ear } from "lucide-react";
import { MicMonitor } from "@/lib/recording/micMonitor";
import { MIC_ADVICE, micVerdict, type MicVerdict } from "@/lib/recording/sound";

/** Listens to a stream's microphone while it is shown; null while there is none. */
export function useMicMonitor(stream: MediaStream | null): MicMonitor | null {
  const [monitor, setMonitor] = useState<MicMonitor | null>(null);
  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const openedAt = performance.now();
    // Everything is kept for a minute in memory, so the test can play it back.
    const m = new MicMonitor(stream, () => performance.now() - openedAt);
    setMonitor(m);
    return () => {
      m.close();
      setMonitor(null);
    };
  }, [stream]);
  return monitor;
}

const FLOOR = -60;
const place = (db: number) => `${Math.min(100, Math.max(0, ((db - FLOOR) / -FLOOR) * 100))}%`;

/** The microphone's level on a -60 to 0 dB scale with the part to aim for marked, and what to do about it in words. */
export function MicMeter({ monitor, advice = true, onVerdict, className = "" }: { monitor: MicMonitor | null; advice?: boolean; onVerdict?: (verdict: MicVerdict) => void; className?: string }) {
  const bar = useRef<HTMLSpanElement>(null);
  const peak = useRef<HTMLSpanElement>(null);
  const [verdict, setVerdict] = useState<MicVerdict>("waiting");

  useEffect(() => {
    if (!monitor) return setVerdict("waiting");
    const id = setInterval(() => {
      const now = performance.now();
      const last = monitor.readings.slice(-3);
      const top = Math.max(FLOOR, ...last.map((r) => r.peakDb));
      const held = Math.max(FLOOR, ...monitor.readings.filter((r) => r.atMs > now - 1500).map((r) => r.peakDb));
      if (bar.current) {
        bar.current.style.width = place(top);
        bar.current.style.backgroundColor = top > -3 ? "var(--danger)" : "";
      }
      if (peak.current) peak.current.style.insetInlineStart = place(held);
      if (advice) setVerdict(micVerdict(monitor.readings, now));
    }, 80);
    return () => clearInterval(id);
  }, [monitor, advice]);

  const told = useRef(onVerdict);
  told.current = onVerdict;
  useEffect(() => void told.current?.(verdict), [verdict]);

  const bad = verdict !== "good" && verdict !== "waiting";
  return (
    <div className={className} dir="ltr">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-line" title="Microphone level. Aim for the marked part.">
        <span className="absolute inset-y-0 bg-ok opacity-25" style={{ left: place(-24), right: `calc(100% - ${place(-3)})` }} aria-hidden />
        <span ref={bar} className="absolute inset-y-0 start-0 rounded-full bg-ok" style={{ width: 0 }} />
        <span ref={peak} className="absolute inset-y-0 w-0.5 bg-ink" style={{ insetInlineStart: 0 }} aria-hidden />
      </div>
      {advice && (
        <p className={`mt-1 flex items-start gap-1 text-[11px] ${bad ? "text-danger" : verdict === "good" ? "text-ok" : "text-ink-muted"}`} role="status">
          {bad ? <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> : verdict === "good" ? <Check className="mt-px h-3 w-3 shrink-0" /> : <Ear className="mt-px h-3 w-3 shrink-0" />}
          {MIC_ADVICE[verdict]}
        </p>
      )}
    </div>
  );
}
