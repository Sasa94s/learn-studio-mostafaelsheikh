"use client";

/** Small pictures of acted scenes and their people, drawn by the same code as the final picture. */
import React, { useEffect, useRef } from "react";
import type { CharacterLook, ManifestSkit, Skit } from "@/types/skit";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { skitData } from "@/lib/cinema/compile";
import { bodyOf, memberPose, skitStateAt } from "@/lib/skits/acting";
import { drawSkit, type DrawPresenter } from "@/lib/skits/draw";
import { drawFigure } from "@/lib/skits/figure";
import { sceneFromSkit } from "@/lib/skits/scene";

/** Where the presenter stands, without loading their picture. */
const silhouette: DrawPresenter = (ctx, b) => {
  ctx.fillStyle = "#8d8f86";
  ctx.beginPath();
  ctx.ellipse(b.x + b.w / 2, b.y + b.h * 0.17, b.w * 0.15, b.h * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(b.x + b.w * 0.27, b.y + b.h * 0.31, b.w * 0.46, b.h * 0.7, b.w * 0.16);
  ctx.fill();
};

/** A moment of the scene: its joke, or its first line. */
export function SkitThumb({ skit }: { skit: Skit }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const { width: W, height: H } = ctx.canvas;
    const data = skitData(sceneFromSkit(skit, { title: "" }), skit, 0, []);
    const line = data.lines.find((l) => l.beat === "joke") ?? data.lines[0];
    const state = skitStateAt({ ...data, card: false, camera: "wide" }, line ? line.startMs + 0.6 * (line.endMs - line.startMs) : 0, W / H);
    ctx.clearRect(0, 0, W, H);
    for (const part of ["place", "people"] as const) drawSkit(ctx, data, state, "light", BRAND_TOKENS.light, silhouette, part);
  }, [skit]);
  return <canvas ref={ref} width={320} height={180} aria-hidden className="aspect-video w-full rounded bg-raised" />;
}

/** One person, standing still. */
export function PersonThumb({ look, className = "h-14 w-10" }: { look?: CharacterLook; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(look);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const { width: W, height: H } = ctx.canvas;
    ctx.clearRect(0, 0, W, H);
    const look = key ? (JSON.parse(key) as CharacterLook) : undefined;
    if (!look) return silhouette(ctx, { x: W * 0.02, y: H * 0.02, w: W * 0.96, h: H * 0.96 }, { x: 0, y: 0, w: W, h: H });
    const member = { id: "one", name: "", look, energy: 0, style: "news" as const, voice: { pitch: 0, pace: 1 } };
    const alone = { version: 1, templateId: "", audience: "adults", layout: "together", place: "studio", place2: "studio", camera: "wide", names: false, card: false, tellPace: 1, ending: "calm", point: "", cast: [member], lines: [], endMs: 1000 } satisfies ManifestSkit;
    ctx.save();
    ctx.translate(W / 2, H * 0.98);
    drawFigure(ctx, look, bodyOf(member), memberPose(alone, 0, 0), (H * 0.94) / 104);
    ctx.restore();
  }, [key]);
  return <canvas ref={ref} width={120} height={168} aria-hidden className={`${className} shrink-0`} />;
}
