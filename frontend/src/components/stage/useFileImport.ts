"use client";

import { useEffect, useRef, useState } from "react";
import type { BlueprintPreset, StageAsset } from "@/types/blueprint";
import { cascade, classifyFile, dragHasFiles, fitWidthPercent, newAssetId, parsePresetJson } from "@/lib/stage/importFiles";
import { putAssetFile } from "@/lib/stage/assetStore";

interface Options {
  /** Drops, pastes and the import command work only while this is true (the canvas is on screen). */
  enabled: boolean;
  /** The stage element, to turn the drop point into stage percent. */
  getStage: () => HTMLElement | null | undefined;
  frameRatio: number;
  onAssets: (assets: StageAsset[]) => void;
  onFont: (file: File) => Promise<void>;
  onPreset: (preset: BlueprintPreset) => Promise<void>;
  /** A project file: opens it. */
  onProject: (file: File) => Promise<void>;
  onMessage: (message: string) => void;
}

export function mediaSize(file: File, kind: StageAsset["kind"]): Promise<{ w: number; h: number }> {
  const url = URL.createObjectURL(file);
  const done = (v: { w: number; h: number }) => {
    URL.revokeObjectURL(url);
    return v;
  };
  return new Promise((resolve) => {
    if (kind === "video") {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => resolve(done({ w: v.videoWidth || 1920, h: v.videoHeight || 1080 }));
      v.onerror = () => resolve(done({ w: 1920, h: 1080 }));
      v.src = url;
      return;
    }
    const img = new Image();
    img.onload = () => resolve(done({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 }));
    img.onerror = () => resolve(done({ w: 800, h: 600 }));
    img.src = url;
  });
}

/**
 * Fast import for the canvas: drop files anywhere on the window, paste an image, or call
 * `importFiles` from File > Import. Images, SVGs and videos are placed on the stage at the drop
 * point (or the centre), fitted to half the stage and cascaded when there are several.
 */
export function useFileImport({ enabled, getStage, frameRatio, onAssets, onFont, onPreset, onProject, onMessage }: Options) {
  const [dropping, setDropping] = useState(false);
  const depth = useRef(0);
  const opts = useRef({ getStage, frameRatio, onAssets, onFont, onPreset, onProject, onMessage });
  opts.current = { getStage, frameRatio, onAssets, onFont, onPreset, onProject, onMessage };

  const importFiles = async (files: File[], at?: { clientX: number; clientY: number }) => {
    const o = opts.current;
    let point = { x: 50, y: 50 };
    const rect = o.getStage()?.getBoundingClientRect();
    if (at && rect && rect.width > 0) {
      const x = ((at.clientX - rect.left) / rect.width) * 100;
      const y = ((at.clientY - rect.top) / rect.height) * 100;
      if (x >= 0 && x <= 100 && y >= 0 && y <= 100) point = { x, y };
    }
    const media: { file: File; kind: StageAsset["kind"] }[] = [];
    const problems: string[] = [];
    let fonts = 0;
    let presets = 0;
    for (const file of files) {
      const c = classifyFile(file.name, file.type, file.size);
      if (!c.kind) {
        problems.push(c.reason ?? file.name);
      } else if (c.kind === "font") {
        try {
          await o.onFont(file);
          fonts++;
        } catch (e) {
          problems.push(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
        }
      } else if (c.kind === "project") {
        // Opening a project reports on its own.
        try {
          await o.onProject(file);
        } catch (e) {
          problems.push(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
        }
      } else if (c.kind === "preset") {
        const parsed = parsePresetJson(await file.text(), file.name);
        if ("error" in parsed) problems.push(parsed.error);
        else {
          await o.onPreset(parsed.preset);
          presets++;
        }
      } else media.push({ file, kind: c.kind });
    }
    let placed = 0;
    if (media.length) {
      const spots = cascade(media.length, point);
      const assets: StageAsset[] = [];
      for (const [i, { file, kind }] of media.entries()) {
        const { w, h } = await mediaSize(file, kind);
        const id = newAssetId();
        await putAssetFile(id, file);
        const aspect = w / h;
        assets.push({
          id,
          kind,
          name: file.name || (kind === "video" ? "Pasted video" : "Pasted image"),
          mimeType: file.type,
          xPercent: Math.round(spots[i].x * 10) / 10,
          yPercent: Math.round(spots[i].y * 10) / 10,
          widthPercent: fitWidthPercent(aspect, o.frameRatio, 0.5, kind === "svg" ? undefined : w),
          aspect,
        });
      }
      try {
        o.onAssets(assets);
        placed = assets.length;
      } catch (e) {
        problems.push(e instanceof Error ? e.message : String(e));
      }
    }
    const done = [
      placed && `${placed} item${placed > 1 ? "s" : ""} placed on the stage`,
      fonts && `${fonts} font${fonts > 1 ? "s" : ""} added to the library`,
      presets && `${presets} preset${presets > 1 ? "s" : ""} imported`,
    ].filter(Boolean);
    if (!done.length && !problems.length) return;
    o.onMessage([done.length ? `Imported: ${done.join(", ")}.` : "", ...problems].filter(Boolean).join(" "));
  };
  const importRef = useRef(importFiles);
  importRef.current = importFiles;

  useEffect(() => {
    if (!enabled) return;
    const onEnter = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer?.types)) return;
      e.preventDefault();
      depth.current++;
      setDropping(true);
    };
    const onOver = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer?.types)) return;
      // Without this the browser (or the Mac app) would open the file instead.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer?.types)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDropping(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer?.types)) return;
      e.preventDefault();
      depth.current = 0;
      setDropping(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) void importRef.current(files, { clientX: e.clientX, clientY: e.clientY });
    };
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void importRef.current(files);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [enabled]);

  return { dropping, importFiles: (files: File[]) => importRef.current(files) };
}
