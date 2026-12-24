"use client";

/** Where a speaking presenter's head, torso, brows and eyes get their movement, and how much. See docs/Motion-Model.md. */
import React, { useSyncExternalStore } from "react";
import { Shuffle } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import type { AvatarVoiceMotion, MotionSource, VoiceMotionSettings } from "@/types/voiceMotion";
import { motionStatus } from "@/lib/voiceMotion/motions";
import { AMOUNT_LIMITS, BLINK_LIMITS, MOTION_PARTS, STRENGTHS, avatarVoiceMotion, nextTake, strengthOf } from "@/lib/voiceMotion/settings";
import { Pick, Range, btn } from "./fields";

const SOURCES: { id: MotionSource; label: string }[] = [
  { id: "model", label: "Learn Studio's motion model" },
  { id: "simple", label: "Simple movement" },
];

function Amounts<T extends AvatarVoiceMotion>({ value, disabled, onChange }: { value: T; disabled?: boolean; onChange: (v: T) => void }) {
  const strength = strengthOf(value)?.id ?? "own";
  return (
    <>
      <Pick
        label="Strength"
        value={strength}
        options={[...STRENGTHS, ...(strength === "own" ? [{ id: "own" as const, label: "Set below" }] : [])]}
        disabled={disabled}
        onChange={(id) => {
          const picked = STRENGTHS.find((s) => s.id === id);
          if (picked) onChange({ ...value, ...picked.amounts });
        }}
      />
      {MOTION_PARTS.map(({ id, label }) => (
        <Range key={id} label={`${label} movement`} value={Math.round(value[id] * 100)} min={AMOUNT_LIMITS.min * 100} max={AMOUNT_LIMITS.max * 100} step={AMOUNT_LIMITS.step * 100} unit="%" disabled={disabled} onCommit={(v) => onChange({ ...value, [id]: v / 100 })} />
      ))}
    </>
  );
}

/** What the avatar brings to every scene that follows it. */
export function AvatarVoiceMotionControls({ value, onChange }: { value: AvatarVoiceMotion; onChange: (v: AvatarVoiceMotion) => void }) {
  return (
    <>
      <Pick label="Movement comes from" value={value.source} options={SOURCES} onChange={(source) => onChange({ ...value, source })} />
      {value.source === "model" ? <Amounts value={value} onChange={onChange} /> : null}
      <p className="text-ink-muted">The model listens to the voice, on this device, and moves the head, torso, eyebrows and eyes with it. Blinks a minute are above. A scene can use settings of its own in the Cinema panel.</p>
    </>
  );
}

/** One scene's choice: as its avatar, or its own. */
export function SceneVoiceMotion({ value, avatar, disabled, onChange }: { value: "avatar" | VoiceMotionSettings | undefined; avatar: AvatarProfile; disabled?: boolean; onChange: (v: "avatar" | VoiceMotionSettings) => void }) {
  const status = useSyncExternalStore(motionStatus.subscribe, motionStatus.get, motionStatus.get);
  const usual = avatarVoiceMotion(avatar);
  const own = value === "avatar" ? null : value;
  const using = value === "avatar" ? usual : value;
  return (
    <>
      <Pick
        label="Movement comes from"
        value={value === "avatar" ? "avatar" : (own?.source ?? "simple")}
        options={[{ id: "avatar" as const, label: `The avatar's settings (${SOURCES.find((s) => s.id === usual.source)!.label})` }, ...SOURCES]}
        disabled={disabled}
        onChange={(id) => onChange(id === "avatar" ? id : { ...(own ?? usual), source: id })}
      />
      {own?.source === "model" ? (
        <>
          <Amounts value={own} disabled={disabled} onChange={onChange} />
          <Range label="Blinks a minute" value={own.blinks} min={BLINK_LIMITS.min} max={BLINK_LIMITS.max} step={1} disabled={disabled} onCommit={(blinks) => onChange({ ...own, blinks })} />
        </>
      ) : null}
      {using?.source === "model" ? (
        <>
          <button type="button" className={btn} disabled={disabled} title="The same voice, moved another way" onClick={() => onChange(nextTake(using))}>
            <Shuffle className="h-3 w-3" /> Another take
          </button>
          {status.state === "working" ? <p role="status" className="text-ink-muted">Working out the movement from the voice. The simple movement plays until it is ready.</p> : null}
          {status.state === "failed" ? <p role="alert" className="text-danger">The motion model could not run, so the simple movement plays. {status.message}</p> : null}
        </>
      ) : null}
      <p className="text-ink-muted">A recording of your own face (Motion Capture panel) plays instead wherever it is on the timeline.</p>
    </>
  );
}
