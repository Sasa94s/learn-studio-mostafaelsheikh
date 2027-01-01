"use client";

/** A page's picture to mark parts on: drag a box over what a step shows, frames, clicks or hides. */
import React, { useEffect, useRef, useState } from "react";
import type { WalkBox, WalkPage } from "@/types/pageWalk";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import type { FrameAsset } from "@/lib/export/painters";
import { getMediaStore } from "@/lib/media/localStore";
import { drawPage } from "@/lib/walk/draw";
import { PAGE_SIZE } from "@/lib/walk/layout";

/** The page's picture from this device: undefined while it loads, null when there is none. */
export function usePagePicture(page: WalkPage | undefined): FrameAsset | null | undefined {
  const [got, setGot] = useState<{ id: string; pic: FrameAsset | null } | null>(null);
  const id = page?.media?.mediaId ?? "";
  useEffect(() => {
    if (!id) return;
    let gone = false;
    let made: ImageBitmap | null = null;
    void getMediaStore()
      .getMedia(id)
      .then(async (m) => {
        made = m ? await createImageBitmap(m.blob.type ? m.blob : new Blob([m.blob], { type: m.record.mime })) : null;
        if (gone) made?.close();
        else setGot({ id, pic: made && { image: made, width: made.width, height: made.height } });
      })
      .catch(() => void (gone || setGot({ id, pic: null })));
    return () => {
      gone = true;
      made?.close();
    };
  }, [id]);
  if (!id) return null;
  return got?.id === id ? got.pic : undefined;
}

interface Props {
  page: WalkPage;
  label: string;
  /** The part that is picked now. */
  value?: WalkBox;
  /** Other parts to show, such as the hidden ones. */
  others?: WalkBox[];
  disabled?: boolean;
  onPick: (box: WalkBox) => void;
}

const round = (n: number) => Math.round(n * 10) / 10;

export function PartPicker({ page, label, value, others = [], disabled, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pic = usePagePicture(page);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const width = 560;
  const height = Math.round((width * (pic?.height ?? PAGE_SIZE.height)) / (pic?.width ?? PAGE_SIZE.width));
  const dragged: WalkBox | null = drag && { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) };
  const shown = dragged ?? value;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const tok = BRAND_TOKENS.light;
    ctx.clearRect(0, 0, width, height);
    drawPage(ctx, { x: 0, y: 0, w: width, h: height }, { ...page, blurs: [] }, { x: 50, y: 50, zoom: 1 }, pic, tok);
    const px = (b: WalkBox) => [(b.x / 100) * width, (b.y / 100) * height, (b.w / 100) * width, (b.h / 100) * height] as const;
    ctx.fillStyle = "rgba(14,15,12,0.55)";
    for (const b of others) ctx.fillRect(...px(b));
    if (shown) {
      ctx.fillStyle = "rgba(14,15,12,0.4)";
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.rect(...px(shown));
      ctx.fill("evenodd");
      ctx.strokeStyle = tok.accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(...px(shown));
    }
  }, [page, pic, shown, others, height]);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) };
  };
  return (
    <div className="max-h-72 overflow-auto rounded border border-edge bg-raised">
      <canvas
        ref={canvas}
        width={width}
        height={height}
        role="img"
        aria-label={label}
        data-part-picker
        className={`block w-full touch-none ${disabled ? "opacity-50" : "cursor-crosshair"}`}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = at(e);
          setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
        }}
        onPointerMove={(e) => drag && setDrag({ ...drag, x1: at(e).x, y1: at(e).y })}
        onPointerUp={() => {
          // A click alone picks nothing: a part has a size.
          if (dragged && dragged.w >= 1.5 && dragged.h >= 0.5) onPick({ x: round(dragged.x), y: round(dragged.y), w: round(dragged.w), h: round(dragged.h) });
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      />
    </div>
  );
}
