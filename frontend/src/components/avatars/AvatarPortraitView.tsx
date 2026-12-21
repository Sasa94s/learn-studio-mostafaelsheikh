"use client";

import React from "react";
import type { AvatarProfile } from "@/types/avatar";

interface Props {
  avatar: AvatarProfile;
  /** Extra CSS filter, used by the stage to stylize the AI avatar. */
  filter?: string;
  className?: string;
  style?: React.CSSProperties;
  /** Hides the "portrait missing" text, for very small frames. */
  compact?: boolean;
  /** A processed copy of the image (such as one with its background removed) to draw instead. */
  srcOverride?: string;
}

/** Simple frames drawn over a kit image when the look says glasses but the image has none. */
export function GlassesOverlay({ anchor }: { anchor: NonNullable<AvatarProfile["glassesAnchor"]> }) {
  return (
    <svg
      viewBox="0 0 100 34"
      aria-hidden="true"
      className="pointer-events-none absolute"
      style={{
        left: `${anchor.xPercent - anchor.widthPercent / 2}%`,
        top: `calc(${anchor.yPercent}% - ${anchor.widthPercent * 0.17}%)`,
        width: `${anchor.widthPercent}%`,
      }}
    >
      <g fill="rgba(255,255,255,0.06)" stroke="#1d1e1a" strokeWidth="3.2">
        <rect x="4" y="5" width="38" height="24" rx="9" />
        <rect x="58" y="5" width="38" height="24" rx="9" />
      </g>
      <path d="M42 15 q8 -6 16 0" fill="none" stroke="#1d1e1a" strokeWidth="3" />
    </svg>
  );
}

/**
 * The avatar's image: an uploaded portrait cropped by its framing, or the kit's cut-out
 * image. Without either it shows a neutral silhouette that says the portrait is missing,
 * never an invented face.
 */
export function AvatarPortraitView({ avatar, filter, className = "", style, compact = false, srcOverride }: Props) {
  const { zoom, offsetXPercent, offsetYPercent } = avatar.framing;
  const src = srcOverride ?? avatar.portrait?.dataUrl ?? avatar.imageUrl;
  const cutout = !avatar.portrait && Boolean(avatar.imageUrl);
  return (
    <div className={`relative overflow-hidden ${className}`} style={style}>
      {src ? (
        <div
          className="relative h-full w-full"
          style={{ transform: `translate(${offsetXPercent}%, ${offsetYPercent}%) scale(${zoom})`, transformOrigin: "50% 30%" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL or brand-kit image */}
          <img
            src={src}
            alt={`${cutout ? "Kit image" : "Portrait"} for ${avatar.name}`}
            draggable={false}
            className={`pointer-events-none h-full w-full select-none ${cutout ? "object-contain object-bottom" : "object-cover"}`}
            style={{ filter }}
          />
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-end bg-[#3a3d34]" role="img" aria-label="Portrait missing">
          <svg viewBox="0 0 100 100" className="h-[88%] w-[88%]" aria-hidden="true">
            <circle cx="50" cy="36" r="20" fill="#9aa094" />
            <path d="M12 100c2-22 18-34 38-34s36 12 38 34z" fill="#9aa094" />
          </svg>
          {!compact && (
            <span className="absolute inset-x-1 top-1 rounded bg-black/55 px-1 py-0.5 text-center text-[9px] font-semibold text-white">
              Portrait missing
            </span>
          )}
        </div>
      )}
    </div>
  );
}
