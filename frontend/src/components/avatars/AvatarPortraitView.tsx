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
}

/**
 * The avatar's uploaded portrait, cropped by its framing. Without an upload it shows a
 * neutral silhouette that says the portrait is missing, never an invented face.
 */
export function AvatarPortraitView({ avatar, filter, className = "", style, compact = false }: Props) {
  const { zoom, offsetXPercent, offsetYPercent } = avatar.framing;
  return (
    <div className={`relative overflow-hidden ${className}`} style={style}>
      {avatar.portrait ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URL from the avatar library
        <img
          src={avatar.portrait.dataUrl}
          alt={`Portrait for ${avatar.name}`}
          draggable={false}
          className="pointer-events-none h-full w-full select-none object-cover"
          style={{
            transform: `translate(${offsetXPercent}%, ${offsetYPercent}%) scale(${zoom})`,
            transformOrigin: "50% 30%",
            filter,
          }}
        />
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
