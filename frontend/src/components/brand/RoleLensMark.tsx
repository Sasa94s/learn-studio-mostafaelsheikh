"use client";

import React from "react";
import { RoleLensId } from "@/types/blueprint";

interface Props {
  lens: RoleLensId;
  size?: number;
  paused?: boolean;
  className?: string;
}

export function RoleLensMark({ lens, size = 36, paused = false, className = "" }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 500 500"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`role-lens-mark ${className}`}
      data-paused={paused ? "true" : undefined}
      aria-label={`Role Lens: ${lens}`}
    >
      <g data-layer="outer-ring" stroke="currentColor" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="250" cy="250" r="196" />
        <g strokeWidth="10" opacity="0.55">
          <path d="M 250 38 L 250 68" />
          <path d="M 250 432 L 250 462" />
          <path d="M 38 250 L 68 250" />
          <path d="M 432 250 L 462 250" />
        </g>
      </g>
      <g data-layer="core-eye" stroke="currentColor" strokeWidth="17" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 102 272 Q 250 194 398 272" />
        <path d="M 102 272 Q 250 350 398 272" />
        <circle cx="250" cy="272" r="38" strokeWidth="14" />
        <circle cx="250" cy="272" r="12" fill="currentColor" stroke="none" />
      </g>
      <g data-layer="base-geometry" stroke="currentColor" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.72">
        <path d="M 114 268 L 114 378" />
        <path d="M 386 268 L 386 378" />
        <path d="M 114 378 L 386 378" />
        <path d="M 114 272 L 250 378 L 386 272" />
      </g>

      {lens === "all" && (
        <>
          <g data-layer="cap-all" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 114 268 L 114 152 L 208 214" strokeWidth="18" />
            <path d="M 386 268 L 386 152 L 292 214" strokeWidth="18" />
            <path d="M 184 166 A 84 84 0 0 1 316 166" strokeWidth="11" opacity="0.72" />
          </g>
          <g data-layer="drawing-accent" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 104 114 A 218 218 0 0 1 396 114" pathLength={100} stroke="var(--accent)" strokeWidth="12" className="role-lens-sweep-trail" />
            <path d="M 104 114 A 218 218 0 0 1 396 114" pathLength={100} stroke="var(--accent)" strokeWidth="24" className="role-lens-sweep-tip" />
          </g>
        </>
      )}

      {lens === "technical-lead" && (
        <>
          <g data-layer="cap-leader" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" className="role-lens-leader-breathe">
            <path d="M 116 206 C 120 116 178 86 250 86 C 322 86 380 116 384 206" strokeWidth="18" />
            <path d="M 88 220 Q 250 176 412 220" strokeWidth="18" />
            <path d="M 230 88 L 234 150 L 266 150 L 270 88" strokeWidth="18" />
            <path d="M 122 202 Q 250 166 378 202" strokeWidth="11" opacity="0.72" />
            <path d="M 164 130 L 192 174" strokeWidth="11" opacity="0.72" />
            <path d="M 336 130 L 308 174" strokeWidth="11" opacity="0.72" />
          </g>
          <g data-layer="drawing-accent" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 116 206 C 120 116 178 86 250 86 C 322 86 380 116 384 206" pathLength={100} stroke="var(--accent)" strokeWidth="20" className="role-lens-pulse-stroke" />
          </g>
        </>
      )}

      {lens === "solution-architect" && (
        <>
          <g data-layer="cap-architect" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 92 220 L 250 86 L 378 182" strokeWidth="18" />
            <path d="M 92 220 L 250 172 L 386 206" strokeWidth="18" />
            <path d="M 92 220 L 154 146 L 210 156" strokeWidth="18" />
            <path d="M 250 172 L 386 152" strokeWidth="18" />
            <path d="M 386 152 A 13 27 0 1 1 386 206 A 13 27 0 1 1 386 152" strokeWidth="18" />
            <path d="M 250 86 L 250 172" strokeWidth="11" opacity="0.72" />
            <path d="M 154 146 L 250 172" strokeWidth="11" opacity="0.72" />
          </g>
          <g data-layer="drawing-accent" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 92 220 L 250 86 L 378 182" pathLength={100} stroke="var(--accent)" strokeWidth="16" className="role-lens-trace-trail" />
            <path d="M 92 220 L 250 86 L 378 182" pathLength={100} stroke="var(--accent)" strokeWidth="26" className="role-lens-trace-tip" />
          </g>
        </>
      )}
    </svg>
  );
}
