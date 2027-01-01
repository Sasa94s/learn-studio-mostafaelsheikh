"use client";

import React, { useEffect, useRef, useState } from "react";
import type { AvatarDesign } from "@/lib/avatars/designer/settings";
import { FIGURE_FEELINGS, FIGURE_MOVE_MS, FIGURE_POSES, drawFigure, figureLookOf } from "@/lib/figures";

const WIDTH = 520;
const HEIGHT = 400;
const HOLD_MS = 1900;

/**
 * The figure being designed, acting: it goes through every pose of the library, or from the pose
 * before to the one that is picked. Drawn with the same function as a picture story.
 */
export function FigurePoses({ design }: { design: AvatarDesign }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tour, setTour] = useState(true);
  const [pose, setPose] = useState({ now: String(design.values.pose), before: String(design.values.pose), at: 0 });
  const [feeling, setFeeling] = useState(String(design.values.feeling));
  const state = useRef({ tour, pose, feeling, design });
  state.current = { tour, pose, feeling, design };

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const frame = (now: number) => {
      const s = state.current;
      const look = figureLookOf(s.design);
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      let [to, from, t] = [s.pose.now, s.pose.before, now - s.pose.at];
      if (s.tour) {
        const i = Math.floor(now / HOLD_MS);
        to = FIGURE_POSES[i % FIGURE_POSES.length].id;
        from = FIGURE_POSES[(i + FIGURE_POSES.length - 1) % FIGURE_POSES.length].id;
        t = now - i * HOLD_MS;
      }
      drawFigure(ctx, still ? FIGURE_MOVE_MS : t, { look, pose: to, feeling: s.feeling, from: { pose: from }, still }, { x: 8, y: 8, w: WIDTH - 16, h: HEIGHT - 16 });
      if (s.tour && canvas.current) canvas.current.dataset.pose = to;
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [tour, pose, feeling, design]);

  const chip = (on: boolean) => `rounded-full px-2.5 py-1 font-semibold ${on ? "bg-accent text-accent-ink" : "bg-raised text-ink-body hover:text-ink"}`;
  return (
    <fieldset className="space-y-2 rounded-lg border border-line px-3 pb-3 pt-1" data-testid="figure-poses">
      <legend className="px-1 font-semibold text-ink">Try the poses</legend>
      <p className="text-ink-muted">How the figure moves from one pose to the next in a picture story. It never leaves its frame.</p>
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} role="img" aria-label={`The figure ${tour ? "going through every pose" : `in the pose ${FIGURE_POSES.find((p) => p.id === pose.now)?.label ?? ""}`}`} className="w-full rounded-lg border border-line bg-[#f4efe4]" />
      <div className="flex flex-wrap gap-1">
        <button type="button" aria-pressed={tour} onClick={() => setTour(true)} className={chip(tour)}>
          All poses
        </button>
        {FIGURE_POSES.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.use}
            aria-pressed={!tour && pose.now === p.id}
            onClick={() => {
              setTour(false);
              setPose((was) => ({ now: p.id, before: was.now, at: performance.now() }));
            }}
            className={chip(!tour && pose.now === p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-ink-body">
        Feeling
        <select value={feeling} onChange={(e) => setFeeling(e.target.value)} className="rounded border border-edge bg-ground px-2 py-1 text-ink">
          {FIGURE_FEELINGS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
