"use client";

import React from "react";
import type { VisibleParts } from "@/types/animationScript";
import { VISIBLE_PARTS, type Frame } from "@/lib/avatars/animationScript";

/** A front-view figure driven by script channels. Only the parts the avatar shows are drawn. */
export function ScriptFigure({ frame, visible }: { frame: Frame; visible: VisibleParts }) {
  const parts = new Set(VISIBLE_PARTS[visible]);
  const g = (k: string, d = 0) => (Number.isFinite(frame[k]) ? frame[k] : d);
  const faceOnly = visible === "face";
  // Face-only avatars fill the box with the head.
  const scale = faceOnly ? 2 : 1;
  const headY = faceOnly ? 100 : 62;
  const lean = parts.has("torso") ? g("body.side") * 40 : 0;
  const yaw = g("head.yaw");
  const pitch = g("head.pitch");
  const roll = g("head.roll");
  const blinkL = g("face.eyeBlinkLeft");
  const blinkR = g("face.eyeBlinkRight");
  const jaw = g("face.jawOpen");
  const smile = (g("face.mouthSmileLeft") + g("face.mouthSmileRight")) / 2 - (g("face.mouthFrownLeft") + g("face.mouthFrownRight")) / 2;
  const pucker = g("face.mouthPucker");
  const brow = g("face.browInnerUp") - (g("face.browDownLeft") + g("face.browDownRight")) / 2;

  const arm = (side: "L" | "R") => {
    // The avatar faces the viewer, so its left arm is on the viewer's right.
    const dir = side === "L" ? 1 : -1;
    const sx = 100 + dir * 30;
    const sy = 118;
    const raise = g(`arm.${side}.raise`, 0.15);
    const elbow = g(`arm.${side}.elbow`, 0.2);
    // An arm reaching toward the camera looks shorter sideways in a front view.
    const across = 1 - 0.7 * Math.min(1, Math.abs(g(`arm.${side}.forward`, 0)));
    const ex = sx + dir * Math.sin(raise) * 34 * across;
    const ey = sy + Math.cos(raise) * 34;
    const fore = raise + elbow;
    const wx = ex + dir * Math.sin(fore) * 30 * across;
    const wy = ey + Math.cos(fore) * 30;
    const fist = g(`hand.${side}.fist`, 0.2);
    return (
      <g key={side}>
        <polyline points={`${sx},${sy} ${ex},${ey} ${wx},${wy}`} fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        {parts.has("hands") && (
          <g>
            {["thumb", "index", "middle", "ring", "pinky"].map((f, i) => {
              const curl = g(`hand.${side}.${f}.curl`, fist);
              const a = fore + dir * (i - 2) * 0.25;
              const l = 10 * (1 - 0.7 * curl);
              return <line key={f} x1={wx} y1={wy} x2={wx + dir * Math.sin(a) * l} y2={wy + Math.cos(a) * l} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />;
            })}
          </g>
        )}
      </g>
    );
  };

  const leg = (side: "L" | "R") => {
    const dir = side === "L" ? 1 : -1;
    const hx = 100 + dir * 14;
    const raise = g(`leg.${side}.raise`, 0.05);
    const knee = g(`leg.${side}.knee`, 0.05);
    const kx = hx + dir * Math.sin(raise) * 30;
    const ky = 186 + Math.cos(raise) * 30;
    const ax = kx - dir * Math.sin(knee) * 10;
    const ay = ky + Math.cos(knee) * 28;
    return <polyline key={side} points={`${hx},186 ${kx},${ky} ${ax},${ay}`} fill="none" stroke="currentColor" strokeWidth={8} strokeLinecap="round" />;
  };

  return (
    <svg viewBox={visible === "full-body" ? "0 0 200 250" : "0 0 200 200"} className="h-56 w-full text-ink-muted" role="img" aria-label="Animation script figure">
      <g transform={`rotate(${lean} 100 186)`}>
        {(parts.has("torso") || visible === "face-hands") && !faceOnly && (
          <path d="M66 118 Q100 108 134 118 L128 186 L72 186 Z" className="fill-surface stroke-edge" strokeWidth={1.5} opacity={parts.has("torso") ? 1 : 0.25} />
        )}
        {parts.has("arms") && !faceOnly && (
          <>
            {arm("L")}
            {arm("R")}
          </>
        )}
        <g transform={`translate(${yaw * -18 * scale} ${pitch * 14 * scale}) rotate(${(roll * 180) / Math.PI} 100 ${headY})`}>
          <g transform={`translate(100 ${headY}) scale(${scale}) translate(-100 -62)`}>
            <ellipse cx={100} cy={62} rx={30} ry={36} className="fill-surface stroke-edge" strokeWidth={1.5} />
            <line x1={84} y1={47 - brow * 6} x2={94} y2={45 - brow * 6} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            <line x1={106} y1={45 - brow * 6} x2={116} y2={47 - brow * 6} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            {/* The avatar's left eye is on the viewer's right. */}
            <ellipse cx={89} cy={56} rx={5} ry={Math.max(0.4, 4.5 * (1 - blinkR))} fill="currentColor" />
            <ellipse cx={111} cy={56} rx={5} ry={Math.max(0.4, 4.5 * (1 - blinkL))} fill="currentColor" />
            <path d={`M${88 + pucker * 6} 78 Q100 ${78 + smile * 8} ${112 - pucker * 6} 78`} fill="none" stroke="currentColor" strokeWidth={1.5} />
            <ellipse cx={100} cy={79 + jaw * 3} rx={(12 - pucker * 6) * (0.6 + jaw * 0.4)} ry={1 + jaw * 9} fill="currentColor" opacity={jaw > 0.05 ? 0.85 : 0} />
          </g>
        </g>
        {parts.has("legs") && (
          <>
            {leg("L")}
            {leg("R")}
          </>
        )}
      </g>
    </svg>
  );
}
