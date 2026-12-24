"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { AvatarKind } from "@/types/avatar";
import type { AvatarPersona, VoiceModelVersion } from "@/types/persona";
import { PERSONA_LIMITS, PERSONA_MOODS, normalizePersona } from "@/lib/avatars/persona";
import {
  MOTION_LIMITS,
  MOTION_PRESET_IDS,
  MOTION_PRESET_LABELS,
  MOTION_UNIT_FIELDS,
  motionStyleFromPreset,
  updateMotionStyle,
} from "@/lib/avatars/motionStyles";
import type { MotionPresetId } from "@/types/avatarMotion";
import { VISIBLE_PARTS_IDS, VISIBLE_PARTS_LABELS } from "@/lib/avatars/animationScript";
import type { VisibleParts } from "@/types/animationScript";
import { AvatarVoiceMotionControls } from "@/components/cinema/VoiceMotionControls";
import { AVATAR_VOICE_MOTION } from "@/lib/voiceMotion/settings";
import { EmotionControls } from "./EmotionControls";
import { MotionPreview } from "./MotionPreview";
import { VoicePreviewButton } from "./VoicePreviewButton";

interface Props {
  kind: AvatarKind;
  persona: AvatarPersona | undefined;
  voiceModels: VoiceModelVersion[];
  /** False when the signed-in user may not list voice versions; the picker then shows the id only. */
  canSeeVoices: boolean;
  onChange: (persona: AvatarPersona) => void;
}

const field = "mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-ink";

function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <label className="block">
      <span className="text-ink-muted">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className={field}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  shown,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-ink-muted">
        {label}
        <span className="font-mono text-accent">{shown}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--accent)]"
      />
    </label>
  );
}

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

/** How an avatar speaks, teaches and performs. Lives inside the avatar editor. */
export function PersonaEditor({ kind, persona, voiceModels, canSeeVoices, onChange }: Props) {
  // Examples stay as typed (empty ones included) until the avatar is saved.
  const p: AvatarPersona = { ...normalizePersona(persona, kind), examples: persona?.examples ?? [] };
  const L = PERSONA_LIMITS;
  const set = (next: Partial<AvatarPersona>) => onChange({ ...p, ...next });
  const speaking = (v: Partial<AvatarPersona["speaking"]>) => set({ speaking: { ...p.speaking, ...v } });
  const teaching = (v: Partial<AvatarPersona["teaching"]>) => set({ teaching: { ...p.teaching, ...v } });
  const delivery = (v: Partial<AvatarPersona["delivery"]>) => set({ delivery: { ...p.delivery, ...v } });
  const pickedVoice = voiceModels.find((v) => v.id === p.delivery.voiceModelId);

  return (
    <div className="mt-4 rounded-lg border border-line bg-surface p-4" aria-label="Persona">
      <h4 className="mb-1 text-sm font-semibold text-ink">Persona</h4>
      <p className="mb-3 text-ink-muted">
        How this avatar speaks, teaches and performs. The script writer follows it, the voice uses the picked version of
        your voice, and lip-sync and gestures follow the script&apos;s performance track.
      </p>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <fieldset className="space-y-2">
          <legend className="mb-1 font-semibold text-ink">Speaking</legend>
          <Select
            label="Dialect"
            value={p.speaking.dialectStyle}
            options={[
              ["egyptian-arabic-tech-english", "Egyptian Arabic + English terms"],
              ["modern-standard-arabic-tech-english", "MSA + English terms"],
              ["english-concise", "Concise English"],
            ]}
            onChange={(dialectStyle) => speaking({ dialectStyle })}
          />
          <Range
            label="English terms"
            value={p.speaking.englishTermsShare}
            min={L.englishTermsShare.min}
            max={L.englishTermsShare.max}
            step={0.05}
            shown={`${Math.round(p.speaking.englishTermsShare * 100)}%`}
            onChange={(englishTermsShare) => speaking({ englishTermsShare })}
          />
          <Range
            label="Pace"
            value={p.speaking.pacingWpm}
            min={L.pacingWpm.min}
            max={L.pacingWpm.max}
            step={1}
            shown={`${p.speaking.pacingWpm} wpm`}
            onChange={(pacingWpm) => speaking({ pacingWpm })}
          />
          <Select
            label="Sentences"
            value={p.speaking.sentenceLength}
            options={[
              ["short", "Short"],
              ["medium", "Medium"],
              ["long", "Long"],
            ]}
            onChange={(sentenceLength) => speaking({ sentenceLength })}
          />
          <Select
            label="Humor"
            value={p.speaking.humor}
            options={[
              ["none", "None"],
              ["light", "Light"],
            ]}
            onChange={(humor) => speaking({ humor })}
          />
          <label className="block">
            <span className="text-ink-muted">Phrases it says often (one per line)</span>
            <textarea
              rows={3}
              dir="auto"
              value={p.speaking.signaturePhrases.join("\n")}
              onChange={(e) => speaking({ signaturePhrases: lines(e.target.value) })}
              className={field}
            />
          </label>
          <label className="block">
            <span className="text-ink-muted">Phrases it never says (one per line)</span>
            <textarea
              rows={3}
              dir="auto"
              value={p.speaking.avoidPhrases.join("\n")}
              onChange={(e) => speaking({ avoidPhrases: lines(e.target.value) })}
              className={field}
            />
          </label>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 font-semibold text-ink">Teaching</legend>
          <Select
            label="Role in the dialogue"
            value={p.teaching.dialogueRole}
            options={[
              ["expert", "Expert who explains"],
              ["curious-asker", "Curious learner who asks"],
              ["summarizer", "Sums up each step"],
            ]}
            onChange={(dialogueRole) => teaching({ dialogueRole })}
          />
          <Select
            label="Structure"
            value={p.teaching.structure}
            options={[
              ["problem-why-example-result", "Problem, why, example, result"],
              ["concept-demo-pitfalls", "Concept, demo, pitfalls"],
            ]}
            onChange={(structure) => teaching({ structure })}
          />
          <Select
            label="Analogies"
            value={p.teaching.analogyStyle}
            options={[
              ["engineering", "Engineering"],
              ["everyday-life", "Everyday life"],
              ["none", "None"],
            ]}
            onChange={(analogyStyle) => teaching({ analogyStyle })}
          />
          <Select
            label="Technical terms"
            value={p.teaching.termIntro}
            options={[
              ["english-then-explain", "Say the English term, then explain"],
              ["arabic-first", "Explain in Arabic, then name the term"],
            ]}
            onChange={(termIntro) => teaching({ termIntro })}
          />
          <Select
            label="Checks understanding"
            value={p.teaching.checkUnderstanding}
            options={[
              ["every-step", "Every step"],
              ["end-of-section", "End of each section"],
              ["never", "Never"],
            ]}
            onChange={(checkUnderstanding) => teaching({ checkUnderstanding })}
          />
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 font-semibold text-ink">Delivery</legend>
          <label className="block">
            <span className="text-ink-muted">Voice version</span>
            <select
              value={p.delivery.voiceModelId ?? ""}
              onChange={(e) => delivery({ voiceModelId: e.target.value || undefined })}
              className={field}
              disabled={!canSeeVoices}
            >
              <option value="">None picked yet</option>
              {!canSeeVoices && p.delivery.voiceModelId && <option value={p.delivery.voiceModelId}>{p.delivery.voiceModelId}</option>}
              {voiceModels
                .filter((v) => v.kind === "speaking" || v.id === p.delivery.voiceModelId)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.versionLabel}
                  </option>
                ))}
            </select>
            {canSeeVoices && p.delivery.voiceModelId && !pickedVoice && (
              <span className="mt-1 block text-danger">This voice version was deleted. Pick another.</span>
            )}
            {pickedVoice && pickedVoice.kind !== "speaking" && (
              <span className="mt-1 block text-danger">
                {pickedVoice.kind === "singing" ? "This is a singing voice. Pick a speaking one." : "Set what this voice is for in the voice library, or pick a speaking one."}
              </span>
            )}
          </label>
          <Range
            label="Restyle pitch"
            value={p.delivery.pitchShiftSemitones}
            min={L.pitchShiftSemitones.min}
            max={L.pitchShiftSemitones.max}
            step={1}
            shown={`${p.delivery.pitchShiftSemitones > 0 ? "+" : ""}${p.delivery.pitchShiftSemitones} st`}
            onChange={(pitchShiftSemitones) => delivery({ pitchShiftSemitones })}
          />
          {canSeeVoices && <VoicePreviewButton voice={pickedVoice} semitones={p.delivery.pitchShiftSemitones} />}
          <Select
            label="Default mood"
            value={p.delivery.defaultMood}
            options={PERSONA_MOODS.map((m) => [m, m[0].toUpperCase() + m.slice(1)])}
            onChange={(defaultMood) => delivery({ defaultMood })}
          />
          <Range
            label="Gestures"
            value={p.delivery.gestureIntensity}
            min={0}
            max={1}
            step={0.05}
            shown={p.delivery.gestureIntensity >= 0.6 ? "lively" : p.delivery.gestureIntensity >= 0.3 ? "moderate" : "calm"}
            onChange={(gestureIntensity) => delivery({ gestureIntensity })}
          />
          <label className="flex items-center justify-between rounded border border-line bg-ground px-3 py-2">
            <span className="text-ink-body">Points at the panel when talking about it</span>
            <input
              type="checkbox"
              checked={p.delivery.pointAtPanels}
              onChange={(e) => delivery({ pointAtPanels: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
          <label className="block">
            <span className="text-ink-muted">Parts it shows (an animation script moves only these)</span>
            <select
              value={p.delivery.visibleParts}
              onChange={(e) => delivery({ visibleParts: e.target.value as VisibleParts })}
              className="w-full rounded border border-edge bg-surface px-2 py-1 text-ink"
            >
              {VISIBLE_PARTS_IDS.map((v) => (
                <option key={v} value={v}>
                  {VISIBLE_PARTS_LABELS[v]}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
      </div>

      <fieldset className="mt-4 space-y-2" aria-label="Motion style">
        <legend className="mb-1 font-semibold text-ink">Motion style</legend>
        <p className="text-ink-muted">
          How it moves while it talks and listens: blinks, breathing, head, face, hands, eye contact and lips. A line in the
          script can use another style for itself.
        </p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="block">
            <span className="text-ink-muted">Style</span>
            <select
              value={p.delivery.motion.preset}
              onChange={(e) => {
                const v = e.target.value as MotionPresetId | "custom";
                if (v !== "custom") delivery({ motion: { ...motionStyleFromPreset(v), dominantHand: p.delivery.motion.dominantHand, prompt: p.delivery.motion.prompt } });
              }}
              className={field}
            >
              {MOTION_PRESET_IDS.map((id) => (
                <option key={id} value={id}>
                  {MOTION_PRESET_LABELS[id]}
                </option>
              ))}
              {p.delivery.motion.preset === "custom" && <option value="custom">{MOTION_PRESET_LABELS.custom}</option>}
            </select>
          </label>
          <Range
            label="Blinks per minute"
            value={p.delivery.motion.blinkPerMinute}
            min={MOTION_LIMITS.blinkPerMinute.min}
            max={MOTION_LIMITS.blinkPerMinute.max}
            step={1}
            shown={String(p.delivery.motion.blinkPerMinute)}
            onChange={(blinkPerMinute) => delivery({ motion: updateMotionStyle(p.delivery.motion, { blinkPerMinute }) })}
          />
          <Select
            label="Main hand"
            value={p.delivery.motion.dominantHand}
            options={[
              ["right", "Right"],
              ["left", "Left"],
            ]}
            onChange={(dominantHand) => delivery({ motion: updateMotionStyle(p.delivery.motion, { dominantHand }) })}
          />
          {MOTION_UNIT_FIELDS.map(({ key, label }) => (
            <Range
              key={key}
              label={label}
              value={p.delivery.motion[key]}
              min={0}
              max={1}
              step={0.05}
              shown={`${Math.round(p.delivery.motion[key] * 100)}%`}
              onChange={(v) => delivery({ motion: updateMotionStyle(p.delivery.motion, { [key]: v }) })}
            />
          ))}
        </div>
        <details className="rounded border border-line bg-ground p-2">
          <summary className="cursor-pointer font-semibold text-ink">Movement with the voice</summary>
          <div className="mt-2 space-y-2">
            <AvatarVoiceMotionControls value={p.delivery.voiceMotion ?? AVATAR_VOICE_MOTION} onChange={(voiceMotion) => delivery({ voiceMotion })} />
          </div>
        </details>
        <label className="block">
          <span className="text-ink-muted">Movement note for the script writer (optional)</span>
          <input
            value={p.delivery.motion.prompt ?? ""}
            maxLength={MOTION_LIMITS.maxPromptChars}
            onChange={(e) => delivery({ motion: { ...p.delivery.motion, prompt: e.target.value || undefined } })}
            placeholder="Uses the hands a lot when counting steps"
            className={field}
          />
        </label>
        <details className="rounded border border-line bg-ground p-2">
          <summary className="cursor-pointer font-semibold text-ink">Advanced: emotions</summary>
          <div className="mt-2">
            <EmotionControls value={p.delivery.emotions} onChange={(emotions) => delivery({ emotions })} />
          </div>
        </details>
        <MotionPreview kind={kind} persona={p} />
      </fieldset>

      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="font-semibold text-ink">
            How it really talks ({p.examples.length}/{L.maxExamples})
          </span>
          <button
            type="button"
            disabled={p.examples.length >= L.maxExamples}
            onClick={() => set({ examples: [...p.examples, { source: "", text: "" }] })}
            className="inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40"
          >
            <Plus className="h-3 w-3" /> Add example
          </button>
        </div>
        <p className="mb-2 text-ink-muted">
          Paste 5 to 10 short transcripts of your own explanations. The script writer copies the voice, not the content.
        </p>
        <ul className="space-y-2">
          {p.examples.map((ex, i) => (
            <li key={i} className="rounded border border-line bg-ground p-2">
              <div className="flex gap-2">
                <input
                  placeholder="Source (video or lesson)"
                  value={ex.source}
                  maxLength={L.maxSourceChars}
                  onChange={(e) => set({ examples: p.examples.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)) })}
                  className="w-full rounded border border-edge bg-surface px-2 py-1 text-ink"
                  aria-label={`Example ${i + 1} source`}
                />
                <button
                  type="button"
                  onClick={() => set({ examples: p.examples.filter((_, j) => j !== i) })}
                  className="rounded border border-edge px-2 text-danger hover:border-danger"
                  aria-label={`Remove example ${i + 1}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <textarea
                rows={3}
                dir="auto"
                value={ex.text}
                maxLength={L.maxExampleChars}
                onChange={(e) => set({ examples: p.examples.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
                className="mt-1 w-full rounded border border-edge bg-surface px-2 py-1 text-ink"
                aria-label={`Example ${i + 1} text`}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
