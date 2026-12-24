"use client";

/**
 * Space plays and pauses from the playhead, wherever the focus is in the studio: the stage, a
 * panel, the timeline or full screen. The key acts when it is released, so holding Space and
 * dragging still pans the canvas without starting playback. While the lesson preview is open,
 * Space plays and pauses the preview, since that is what the stage shows.
 */
import { useEffect, useRef } from "react";
import { spaceIsTaken } from "@/lib/workspace/viewport";
import { useStudioScene } from "./useStudioScene";

interface Props {
  preview: { open: boolean; toggle: () => void };
}

export function SpacePlayback({ preview }: Props) {
  const { scene, playing, setPlaying } = useStudioScene();
  const toggle = useRef(() => {});
  toggle.current = () => {
    if (preview.open) preview.toggle();
    else if (scene) setPlaying(!playing);
  };

  useEffect(() => {
    let armed = false;
    const disarm = () => {
      armed = false;
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || spaceIsTaken(e.target)) {
        armed = false;
        return;
      }
      // Space must not press a focused button, open a list or scroll the page.
      e.preventDefault();
      if (!e.repeat) armed = true;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !armed) return;
      armed = false;
      e.preventDefault();
      toggle.current();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", disarm);
    // A press while Space is held is a pan, not a tap.
    window.addEventListener("pointerdown", disarm, true);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", disarm);
      window.removeEventListener("pointerdown", disarm, true);
    };
  }, []);

  return null;
}
