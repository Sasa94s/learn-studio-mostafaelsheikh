"use client";

import React from "react";
import type { DeviceFrameEffect, EffectStack } from "@/types/effects";
import { layerEffectsCss } from "@/lib/effects/effects";
import { DEVICE_FINISH, DEVICE_FRAMES } from "@/lib/effects/deviceFrames";

/** A CSS-drawn device around its children. Sizes are in container width units of the frame. */
export function DeviceFrame({ effect, children }: { effect: DeviceFrameEffect; children: React.ReactNode }) {
  const spec = DEVICE_FRAMES[effect.device];
  const c = DEVICE_FINISH[effect.finish];
  const [top, right, bottom, left] = spec.bezel;
  const w = (n: number) => `${n}cqw`;
  return (
    <div className="relative" style={{ containerType: "inline-size" }} data-device={effect.device}>
      <div
        className="relative"
        style={{
          padding: `${w(top)} ${w(right)} ${w(bottom)} ${w(left)}`,
          background: c.body,
          border: `max(1px, 0.3cqw) solid ${c.edge}`,
          borderRadius: w(spec.radius),
        }}
      >
        {spec.notch && (
          <span
            aria-hidden="true"
            className="absolute left-1/2 -translate-x-1/2"
            style={{ top: w(1.8), width: w(22), height: w(2.6), borderRadius: w(2), background: c.glass }}
          />
        )}
        {spec.toolbar && (
          <span aria-hidden="true" className="absolute flex items-center" style={{ top: 0, left: w(2), right: w(2), height: w(top), gap: w(1) }}>
            {[0, 1, 2].map((i) => (
              <span key={i} style={{ width: w(1.6), height: w(1.6), borderRadius: "50%", background: c.detail }} />
            ))}
            <span style={{ marginInlineStart: w(3), flex: 1, height: w(3), borderRadius: w(1.5), background: c.glass, opacity: 0.7 }} />
          </span>
        )}
        {!spec.toolbar && !spec.notch && (
          <span
            aria-hidden="true"
            className="absolute left-1/2 -translate-x-1/2 rounded-full"
            style={{ top: w(top / 2 - 0.4), width: w(0.8), height: w(0.8), background: c.detail }}
          />
        )}
        <div className="relative overflow-hidden" style={{ borderRadius: w(spec.screenRadius), background: c.glass }}>
          {children}
        </div>
      </div>
      {spec.baseHeight && (
        <div
          aria-hidden="true"
          style={{
            margin: `0 ${w(-6)}`,
            height: w(spec.baseHeight),
            background: `linear-gradient(${c.edge}, ${c.body})`,
            borderRadius: `0 0 ${w(3)} ${w(3)}`,
          }}
        />
      )}
      {spec.standHeight && (
        <div aria-hidden="true" className="flex flex-col items-center">
          <div style={{ width: w(14), height: w(spec.standHeight), background: c.edge }} />
          <div style={{ width: w(34), height: w(1.6), borderRadius: w(1), background: c.body }} />
        </div>
      )}
    </div>
  );
}

interface Props {
  stack: EffectStack;
  allowNeon: boolean;
  /** Unique per stage and layer, for the SVG filter ids. */
  scope: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Draws a layer's effect stack around its content: picture effects on the content, then the
 * device frame, then corners, border, shadow and reflection on the outside.
 */
export function EffectLayer({ stack, allowNeon, scope, className, style, children }: Props) {
  const fx = layerEffectsCss(stack, { allowNeon, scope });
  if (!fx.active) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  const picture = (
    <div className="h-full w-full" style={fx.picture} data-effects="picture">
      {children}
    </div>
  );
  return (
    <div className={className} style={{ ...style, ...fx.edge }} data-effects="edge">
      {fx.matrices.length > 0 && (
        <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
          {fx.matrices.map((m) => (
            <filter key={m.id} id={m.id} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={m.values} />
            </filter>
          ))}
        </svg>
      )}
      {fx.frame ? <DeviceFrame effect={fx.frame}>{picture}</DeviceFrame> : picture}
    </div>
  );
}
