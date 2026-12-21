"use client";

/**
 * Title clips (intros, outros, lower thirds, chapters) drawn over the stage at the playhead, for
 * StagePreview's `overlay`. Reads the scene and time from useStudioScene(); colours come from
 * the brand tokens through titleStyle(), and each title plays its clip's transition in.
 */
import React, { useEffect, useRef, useState } from "react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { activeTitles, transitionInStyle } from "@/lib/media/timelineClips";
import { titleStyle, titleTemplate } from "@/lib/media/titleTemplates";

export function StageTitles() {
  const { scene, timeMs } = useStudioScene();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1280);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || 1280));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const titles = activeTitles(scene, timeMs);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-30" aria-hidden={titles.length === 0}>
      {titles.map(({ clipId, payload, enter, transition }) => {
        const tpl = titleTemplate(payload.templateId);
        if (!tpl) return null;
        const css = titleStyle(tpl, width);
        const motion = transitionInStyle(transition, enter);
        return (
          <div key={clipId} dir={payload.direction} style={{ ...css.box, ...motion, transformOrigin: "center" }}>
            <div style={css.heading}>{payload.heading}</div>
            {payload.subheading ? <div style={css.subheading}>{payload.subheading}</div> : null}
          </div>
        );
      })}
    </div>
  );
}
