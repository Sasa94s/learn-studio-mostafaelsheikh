"use client";

import React from "react";
import { Box, Pause, Play, Shuffle } from "lucide-react";
import type { AvatarKind } from "@/types/avatar";
import type { MotionPlan, Viseme, WordTiming } from "@/types/avatarMotion";
import type { AvatarPersona, PerformanceTrack } from "@/types/persona";
import { estimateWordTimings, frameAt, planMotion, type MotionFrame } from "@/lib/avatars/motionPlanner";
import { talkingHeadOptions, toTalkingHeadSpeech } from "@/lib/avatars/talkingHead";

/** Mouth width, opening and rounding for each viseme, for the flat preview figure. */
const MOUTH: Record<Viseme, [number, number, boolean]> = {
  sil: [0.5, 0, false],
  PP: [0.45, 0, false],
  FF: [0.5, 0.06, false],
  TH: [0.55, 0.15, false],
  DD: [0.6, 0.25, false],
  kk: [0.6, 0.3, false],
  CH: [0.45, 0.3, true],
  SS: [0.65, 0.12, false],
  nn: [0.55, 0.18, false],
  RR: [0.45, 0.25, true],
  aa: [0.6, 0.7, false],
  E: [0.7, 0.35, false],
  I: [0.75, 0.2, false],
  O: [0.4, 0.55, true],
  U: [0.3, 0.35, true],
};

const MOOD_BROW: Record<string, number> = { neutral: 0, happy: -2, excited: -4, serious: 2, curious: -3, concerned: 3 };
const MOOD_SMILE: Record<string, number> = { neutral: 0, happy: 0.8, excited: 1, serious: -0.2, curious: 0.3, concerned: -0.6 };

const SAMPLE_LINE = "بص على الـ diagram ده، الـ client بيعمل retry لما الـ timeout يخلص.";

/** Arm angle (degrees from hanging down) for each gesture at full stroke. */
function armAngle(f: MotionFrame): number {
  if (!f.gesture) return 0;
  const g = f.gesture.gesture;
  const size = 0.6 + 0.4 * f.gesture.size;
  const full =
    g === "point-at-target" ? 100 : g === "thumbs-up" ? 70 : g === "shrug" ? 45 : g === "open-hands" ? 55 : g === "count-on-fingers" ? 80 : g === "thinking" ? 120 : g === "emphasis-beat" ? 60 : g === "beat" ? 35 : 0;
  return full * size * f.gestureAmount;
}

/** A flat figure that shows the plan's layers: mouth, blinks, mood, gestures, look, breathing. */
function Figure({ frame, smileBaseline }: { frame: MotionFrame; smileBaseline: number }) {
  const [w, open, round] = MOUTH[frame.viseme];
  const amount = frame.viseme === "sil" ? 0 : frame.visemeWeight;
  const mouthW = 18 * (round ? w : w * 1.1) + 6;
  const mouthH = 1.5 + 14 * open * amount;
  const smile = (smileBaseline + MOOD_SMILE[frame.mood] * frame.moodIntensity) * 6;
  const brow = MOOD_BROW[frame.mood] * frame.moodIntensity;
  const eyeOpen = 6 * (1 - frame.blink);
  const lookX = frame.look === "diagram" ? 3 : frame.look === "other-avatar" ? -3 : frame.look === "away" ? -2 : 0;
  const lookY = frame.look === "away" ? -2 : frame.look === "captions" ? 3 : 0;
  const nod = frame.gesture?.gesture === "nod" ? 4 * frame.gestureAmount : 0;
  const right = frame.gesture?.hand !== "left";
  const angle = armAngle(frame);
  const breath = frame.breath * 1.5;
  const arm = (side: "left" | "right") => {
    const sx = side === "left" ? 62 : 138;
    const a = (side === "right") === right ? angle : 0;
    const dir = side === "left" ? -1 : 1;
    const rad = (a * Math.PI) / 180;
    const ex = sx + dir * Math.sin(rad) * 48;
    const ey = 132 + Math.cos(rad) * 48;
    return <line x1={sx} y1={132} x2={ex} y2={ey} stroke="currentColor" strokeWidth={9} strokeLinecap="round" />;
  };
  return (
    <svg viewBox="0 0 260 200" className="h-48 w-full text-ink-muted" role="img" aria-label="Motion preview figure">
      <rect x={196} y={40} width={56} height={40} rx={4} className="fill-ground stroke-edge" strokeWidth={1} />
      <text x={224} y={64} textAnchor="middle" className="fill-ink-muted text-[9px]">
        diagram
      </text>
      <g transform={`translate(0 ${breath})`}>
        <path d="M50 200 Q50 124 100 124 L100 124 Q150 124 150 200 Z" transform="translate(0 4)" className="fill-surface stroke-edge" strokeWidth={1.5} />
        {arm("left")}
        {arm("right")}
        <g transform={`translate(0 ${nod})`}>
          <circle cx={100} cy={78} r={40} className="fill-surface stroke-edge" strokeWidth={1.5} />
          <line x1={80} y1={60 + brow} x2={92} y2={58 + brow} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          <line x1={108} y1={58 + brow} x2={120} y2={60 + brow} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
          <ellipse cx={86} cy={70} rx={6} ry={Math.max(0.4, eyeOpen)} className="fill-ground stroke-edge" />
          <ellipse cx={114} cy={70} rx={6} ry={Math.max(0.4, eyeOpen)} className="fill-ground stroke-edge" />
          {eyeOpen > 1.5 && (
            <>
              <circle cx={86 + lookX} cy={70 + lookY} r={2.5} fill="currentColor" />
              <circle cx={114 + lookX} cy={70 + lookY} r={2.5} fill="currentColor" />
            </>
          )}
          <path d={`M${100 - mouthW / 2} 96 Q100 ${96 + smile} ${100 + mouthW / 2} 96`} fill="none" stroke="currentColor" strokeWidth={1.5} />
          <ellipse cx={100} cy={96 + smile / 3} rx={mouthW / 2} ry={mouthH / 2} fill="currentColor" opacity={amount ? 0.8 : 0} />
        </g>
      </g>
    </svg>
  );
}

/** The layers of the plan over time, with the playhead: a read-only performance lane. */
function Lane({ plan, t }: { plan: MotionPlan; t: number }) {
  const d = Math.max(1, plan.durationMs);
  const pct = (ms: number) => `${(ms / d) * 100}%`;
  const row = "relative h-3 rounded bg-ground";
  return (
    <div className="space-y-1" aria-label="Performance lane">
      {[
        ["Mouth", plan.visemes.map((v) => [v.startMs, v.durationMs, v.viseme] as const)],
        ["Blinks", plan.blinks.map((b) => [b.startMs, b.durationMs, "blink"] as const)],
        ["Gestures", plan.gestures.map((g) => [g.startMs, g.durationMs, g.gesture] as const)],
        ["Look", plan.looks.filter((l) => l.target !== "camera").map((l) => [l.startMs, l.durationMs, l.target] as const)],
      ].map(([label, keys]) => (
        <div key={label as string} className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
          <span className="text-ink-muted">{label as string}</span>
          <div className={row}>
            {(keys as readonly (readonly [number, number, string])[]).map(([s, len, name], i) => (
              <span key={i} title={name} className="absolute top-0 h-3 rounded-sm bg-accent opacity-60" style={{ left: pct(s), width: `max(2px, ${pct(len)})` }} />
            ))}
            <span className="absolute top-[-2px] h-4 w-px bg-ink" style={{ left: pct(t) }} />
          </div>
        </div>
      ))}
    </div>
  );
}

interface Props {
  kind: AvatarKind;
  persona: AvatarPersona;
}

/**
 * Plays a line with the avatar's motion style. The flat figure works with no model; a rigged
 * model (.glb) picked here plays the same plan in TalkingHead. The voice is not made yet, so
 * word times come from the text and the persona's pace.
 */
export function MotionPreview({ kind, persona }: Props) {
  const [text, setText] = React.useState(SAMPLE_LINE);
  const [seed, setSeed] = React.useState(1);
  const [t, setT] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [rigStatus, setRigStatus] = React.useState<string>("");
  const headRef = React.useRef<import("@met4citizen/talkinghead").TalkingHead | null>(null);
  const rigNode = React.useRef<HTMLDivElement>(null);
  const speaker = kind === "primary-human-3d" ? "primary" : "secondary";
  const style = persona.delivery.motion;

  const { plan, words } = React.useMemo(() => {
    const track: PerformanceTrack = {
      version: 1,
      beats: [
        {
          speaker,
          text: text.trim() || SAMPLE_LINE,
          mood: persona.delivery.defaultMood,
          gesture: /diagram/i.test(text) ? "point-at-target" : "open-hands",
          ...(/diagram/i.test(text) ? { pointAt: "diagram" as const, gestureOnWord: "diagram" } : {}),
          pauseAfterMs: 600,
        },
      ],
    };
    const pace = persona.speaking.pacingWpm;
    const ws: WordTiming[] = estimateWordTimings(track, { primary: pace, secondary: pace }).map((w) => ({ ...w, startMs: w.startMs + 400 }));
    const p = planMotion({ track, speaker, style, defaultMood: persona.delivery.defaultMood, pointAtPanels: persona.delivery.pointAtPanels, words: ws, seed });
    return { plan: { ...p, durationMs: p.durationMs + 400 }, words: ws };
  }, [text, seed, speaker, style, persona.delivery.defaultMood, persona.delivery.pointAtPanels, persona.speaking.pacingWpm]);

  React.useEffect(() => {
    if (!playing) return;
    const start = performance.now() - t;
    let raf = 0;
    const tick = () => {
      const now = performance.now() - start;
      if (now >= plan.durationMs) {
        setT(plan.durationMs);
        setPlaying(false);
        return;
      }
      setT(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // The start time is taken once when play begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, plan]);

  React.useEffect(() => () => headRef.current?.stop(), []);

  const play = () => {
    if (playing) {
      setPlaying(false);
      headRef.current?.stopSpeaking();
      return;
    }
    setT(0);
    setPlaying(true);
    const head = headRef.current;
    if (head) playOnRig(head, plan, words, rigNode.current);
  };

  const loadRig = async (file: File) => {
    if (!rigNode.current) return;
    setRigStatus("Loading the model…");
    try {
      const { TalkingHead } = await import("@met4citizen/talkinghead");
      headRef.current?.stop();
      const head = new TalkingHead(rigNode.current, talkingHeadOptions(style));
      await head.showAvatar({ url: URL.createObjectURL(file), body: "M", avatarMood: "neutral" });
      headRef.current = head;
      setRigStatus(`${file.name} is loaded. It stays on this device and is not saved.`);
    } catch (e) {
      headRef.current = null;
      setRigStatus(`This model could not be played: ${(e as Error).message}. It needs a Mixamo-compatible rig and ARKit and Oculus viseme blend shapes.`);
    }
  };

  const frame = frameAt(plan, t);
  return (
    <div className="mt-3 rounded border border-line bg-ground p-3" aria-label="Motion preview">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          dir="auto"
          aria-label="Line to preview"
          className="w-full basis-full rounded border border-edge bg-surface px-2 py-1 text-ink"
        />
        <button type="button" onClick={play} className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent">
          {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />} {playing ? "Stop" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => setSeed((s) => s + 1)}
          title="Another take: new blink times, sway and beat gestures"
          className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent"
        >
          <Shuffle className="h-3 w-3" /> New take
        </button>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent">
          <Box className="h-3 w-3" /> Rigged model (.glb)
          <input type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => e.target.files?.[0] && loadRig(e.target.files[0])} />
        </label>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Figure frame={frame} smileBaseline={style.smileBaseline} />
        <div ref={rigNode} className={headRef.current || rigStatus ? "h-48 w-full rounded bg-surface" : "hidden"} />
      </div>
      {rigStatus && <p className="mt-1 text-ink-muted">{rigStatus}</p>}
      <p className="my-2 text-ink-muted">
        Take {seed} · {(plan.durationMs / 1000).toFixed(1)} s · {plan.blinks.length} blinks · {plan.gestures.length} gestures · word times estimated from the
        text until the voice is made.
      </p>
      <Lane plan={plan} t={t} />
    </div>
  );
}

/** Plays the plan on a loaded TalkingHead model, with silent audio for the timing. */
function playOnRig(head: import("@met4citizen/talkinghead").TalkingHead, plan: MotionPlan, words: WordTiming[], node: HTMLElement | null) {
  const speech = toTalkingHeadSpeech(plan, words);
  const rate = head.audioCtx.sampleRate;
  const audio = head.audioCtx.createBuffer(1, Math.max(1, Math.ceil((plan.durationMs / 1000) * rate)), rate);
  const rect = node?.getBoundingClientRect();
  const markers = speech.cues.map((c) => () => {
    if (c.kind === "mood") head.setMood(c.mood);
    else if (c.kind === "gesture") head.playGesture(c.gesture, c.durationSec, c.mirror);
    else if (c.target === "camera") head.lookAtCamera(c.durationMs);
    else if (rect) {
      // The diagram sits to the right of the figure; the other avatar to the left.
      const x = c.target === "other-avatar" || c.target === "away" ? rect.left : rect.right;
      const y = c.target === "captions" ? rect.bottom : rect.top + rect.height * 0.3;
      head.lookAt(x, y, c.durationMs);
    }
  });
  head.speakAudio({
    audio,
    words: speech.words,
    wtimes: speech.wtimes,
    wdurations: speech.wdurations,
    visemes: speech.visemes,
    vtimes: speech.vtimes,
    vdurations: speech.vdurations,
    markers,
    mtimes: speech.cues.map((c) => c.atMs),
  });
}
