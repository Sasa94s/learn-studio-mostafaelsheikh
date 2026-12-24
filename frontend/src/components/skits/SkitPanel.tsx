"use client";

/**
 * The Acted scene panel: teach something through a short scene that people act. Pick a template or
 * start your own, then change the script, the cast and how it is filmed. Every change is one
 * undoable step; the timeline, the camera and the acting follow it. See docs/Acted-Scenes.md.
 */
import { Lookers, WhoDoes } from "./Lookers";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ClipboardCopy, Lightbulb, Play, Plus, Trash2 } from "lucide-react";
import type { CharacterLook, Skit, SkitLine, SkitMember } from "@/types/skit";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { Check, Pick, Range, Section, Words, btn, field, pressed } from "@/components/cinema/fields";
import { TALK_PRESETS, TALK_STYLES } from "@/lib/cinema/talkStyles";
import { addLine, addMember, castAs, moveLine, moveMember, ownSkit, removeLine, removeMember, setLine, setMember } from "@/lib/skits/edit";
import { HAIR_COLORS, LOOK_COLORS, LOOK_OPTIONS, PEOPLE, SKINS, lookColor } from "@/lib/skits/looks";
import { LEAD_MS, editSkit, lineSpans, sceneFromSkit } from "@/lib/skits/scene";
import { AUDIENCES, BEATS, CAMERAS, EMOTIONS, GESTURES, LISTENING, MAX_CAST, MAX_LINES, PACE, PITCH, PLACES, TELL_PACE, adviceFor, scriptText, withScript, writingBrief } from "@/lib/skits/skit";
import { OWN_SHAPE, SKIT_TEMPLATES, skitFromTemplate, skitTemplate } from "@/lib/skits/templates";
import { addScene, newId } from "@/lib/timeline";
import { engineVoices } from "@/lib/voice/narrator";
import { ReactionPick } from "@/components/reactions/ReactionPick";
import { PersonThumb, SkitThumb } from "./thumbs";

type Edit = (fn: (skit: Skit) => Skit) => void;
const AUDIENCE_OPTIONS = (Object.keys(AUDIENCES) as Skit["audience"][]).map((id) => ({ id, label: AUDIENCES[id].label }));
const icon = "rounded p-1 text-ink-muted hover:bg-raised hover:text-ink disabled:opacity-30";

export function SkitPanel() {
  const { scene, video, setVideo, selectScene, setTimeMs, editScene, lesson, canEdit } = useStudioScene();
  const skit = scene?.skit;
  const [choosing, setChoosing] = useState(false);
  if (!scene) return <p className="text-xs text-ink-muted">Open a lesson and add a scene to teach through an acted scene.</p>;

  const add = (made: Skit, title: string) => {
    const next = sceneFromSkit(made, { title, presetId: scene.presetId ?? lesson?.presetId });
    setVideo(addScene(video, next, video.scenes.findIndex((s) => s.id === scene.id) + 1));
    selectScene(next.id);
    setTimeMs(LEAD_MS);
    setChoosing(false);
  };
  const edit: Edit = (fn) => editScene((s) => editSkit(s, fn));

  return (
    <div className="space-y-3 text-xs" data-skit-panel>
      {skit && !choosing ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <p dir="auto" className="font-semibold text-ink">
              {skitTemplate(skit.templateId)?.title ?? "Your own scene"}
            </p>
            <button type="button" className={btn} disabled={!canEdit} onClick={() => setChoosing(true)}>
              <Plus className="h-3 w-3" /> New acted scene
            </button>
          </div>
          <Advice skit={skit} />
          <Setting skit={skit} edit={edit} disabled={!canEdit} />
          <Cast skit={skit} edit={edit} disabled={!canEdit} />
          <Lines skit={skit} edit={edit} disabled={!canEdit} />
          <Script skit={skit} edit={edit} disabled={!canEdit} />
        </>
      ) : (
        <Templates disabled={!canEdit} onAdd={add} onBack={skit ? () => setChoosing(false) : undefined} />
      )}
    </div>
  );
}

function Templates({ disabled, onAdd, onBack }: { disabled: boolean; onAdd: (skit: Skit, title: string) => void; onBack?: () => void }) {
  const [audience, setAudience] = useState<Skit["audience"] | "all">("all");
  const skits = useMemo(() => new Map(SKIT_TEMPLATES.map((t) => [t.id, skitFromTemplate(t)])), []);
  return (
    <>
      <p className="text-ink-muted">People act a short situation, somebody jokes, and the information lands right after the laugh. Pick one: it comes as a new scene with a full script to change.</p>
      <div className="flex flex-wrap gap-1">
        {[{ id: "all" as const, label: "All" }, ...AUDIENCE_OPTIONS].map((a) => (
          <button key={a.id} type="button" className={pressed(audience === a.id)} aria-pressed={audience === a.id} onClick={() => setAudience(a.id)}>
            {a.label}
          </button>
        ))}
        {onBack ? (
          <button type="button" className={`${btn} ml-auto`} onClick={onBack}>
            Back to this scene
          </button>
        ) : null}
      </div>
      <div role="group" aria-label="Acted scene templates" className="grid grid-cols-2 gap-2">
        {SKIT_TEMPLATES.filter((t) => audience === "all" || t.audience === audience).map((t) => (
          <button key={t.id} type="button" aria-label={t.label} disabled={disabled} onClick={() => onAdd(skitFromTemplate(t), t.title)} className="flex flex-col justify-start rounded border border-edge p-1.5 text-left hover:border-accent disabled:opacity-40">
            <SkitThumb skit={skits.get(t.id)!} />
            <span dir="auto" className="mt-1 block font-semibold text-ink">
              {t.title}
            </span>
            <span className="block text-ink-muted">{t.label}</span>
            <span dir="auto" className="mt-0.5 block text-ink-muted">
              {t.use}
            </span>
          </button>
        ))}
        <button type="button" disabled={disabled} onClick={() => onAdd(ownSkit(), "Acted scene")} className="flex min-h-24 flex-col items-center justify-center gap-1 rounded border border-dashed border-edge p-2 text-ink hover:border-accent disabled:opacity-40">
          <Plus className="h-4 w-4 text-accent" /> Start your own
        </button>
      </div>
    </>
  );
}

function Advice({ skit }: { skit: Skit }) {
  const list = useMemo(() => adviceFor(skit), [skit]);
  if (!list.length) return null;
  return (
    <ul aria-label="Advice" className="space-y-1 rounded border border-edge bg-raised p-2 text-ink">
      {list.slice(0, 4).map((a) => (
        <li key={a} dir="auto" className="flex gap-1.5">
          <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-accent" /> {a}
        </li>
      ))}
    </ul>
  );
}

interface PartProps {
  skit: Skit;
  edit: Edit;
  disabled: boolean;
}

function Setting({ skit, edit, disabled }: PartProps) {
  const set = (patch: Partial<Skit>) => edit((s) => ({ ...s, ...patch }));
  const split = skit.layout === "split";
  return (
    <Section title="Scene">
      <div className="grid grid-cols-2 gap-2">
        <Pick label="For" value={skit.audience} options={AUDIENCE_OPTIONS} disabled={disabled} onChange={(audience) => set({ audience })} />
        <Pick label="Camera" value={skit.camera} options={CAMERAS} disabled={disabled} onChange={(camera) => set({ camera })} />
        <Pick label={split ? "First place" : "Place"} value={skit.place} options={PLACES} disabled={disabled} onChange={(place) => set({ place })} />
        {split ? <Pick label="Second place" value={skit.place2} options={PLACES} disabled={disabled} onChange={(place2) => set({ place2 })} /> : null}
      </div>
      <Check label="Each in a place of their own, on the phone" checked={split} disabled={disabled || skit.cast.length !== 2} onChange={(on) => set({ layout: on ? "split" : "together" })} />
      <Check label="Names over the subtitles" checked={skit.names} disabled={disabled} onChange={(names) => set({ names })} />
      <Check label="People laugh, gasp and sigh out loud" checked={skit.sounds !== false} disabled={disabled} onChange={(on) => set({ sounds: on ? undefined : false })} />
      <Check label="Show the information on a card while it is said" checked={skit.card} disabled={disabled} onChange={(card) => set({ card })} />
      <Range label="Pace of the explanation, against the acting" value={skit.tellPace} min={TELL_PACE.min} max={TELL_PACE.max} step={0.05} unit="×" disabled={disabled} onCommit={(tellPace) => set({ tellPace })} />
      <Check label="Exciting ending: the information and the last words win the viewer over" checked={skit.ending === "exciting"} disabled={disabled} onChange={(on) => set({ ending: on ? "exciting" : "calm" })} />
      {!split && skit.cast.length > 1 && (
        <Lookers
          people={skit.cast}
          picked={skit.lookAtZoom ?? []}
          disabled={disabled}
          onChange={(ids) => set({ lookAtZoom: ids.length ? ids : undefined })}
        />
      )}
      {!split && skit.cast.length > 1 && (
        <WhoDoes
          label="Listen to the speaker"
          legend="Who listens while somebody else speaks"
          people={skit.cast}
          picked={skit.listen?.who ?? []}
          disabled={disabled}
          onChange={(who) => set({ listen: who.length ? { ...LISTENING, ...skit.listen, who } : undefined })}
        >
          {skit.listen && (
            <>
              <Range label="Looks back at the camera" value={skit.listen.camera} min={0} max={1} step={0.1} disabled={disabled} onCommit={(camera) => set({ listen: { ...skit.listen!, camera } })} />
              <Range label="Nods" value={skit.listen.nods} min={0} max={1} step={0.1} disabled={disabled} onCommit={(nods) => set({ listen: { ...skit.listen!, nods } })} />
            </>
          )}
        </WhoDoes>
      )}
      <Words label="The information" value={skit.point} max={240} lines={2} disabled={disabled} onCommit={(point) => set({ point })} />
    </Section>
  );
}

function Cast({ skit, edit, disabled }: PartProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Section title="Cast, from left to right">
      {skit.cast.map((m, i) => (
        <div key={m.id} className="rounded border border-edge p-1.5">
          <div className="flex items-center gap-2">
            <PersonThumb look={m.look} />
            <div className="min-w-0 flex-1">
              <Words label="Name" value={m.name} max={40} disabled={disabled} onCommit={(name) => name.trim() && edit((s) => setMember(s, m.id, { name: name.trim() }))} />
            </div>
            <button type="button" className={icon} aria-label={`Move ${m.name} left`} disabled={disabled || i === 0} onClick={() => edit((s) => moveMember(s, m.id, -1))}>
              <ArrowLeft className="h-3 w-3" />
            </button>
            <button type="button" className={icon} aria-label={`Move ${m.name} right`} disabled={disabled || i === skit.cast.length - 1} onClick={() => edit((s) => moveMember(s, m.id, 1))}>
              <ArrowRight className="h-3 w-3" />
            </button>
            <button type="button" className={icon} aria-label={`Remove ${m.name} and their lines`} title="Removes their lines too" disabled={disabled || skit.cast.length < 2} onClick={() => edit((s) => removeMember(s, m.id))}>
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
          <button type="button" className={`${btn} mt-1.5`} aria-expanded={openId === m.id} onClick={() => setOpenId(openId === m.id ? null : m.id)}>
            Look and voice of {m.name}
          </button>
          {openId === m.id ? <Member skit={skit} member={m} edit={edit} disabled={disabled} /> : null}
        </div>
      ))}
      <button type="button" className={btn} disabled={disabled || skit.cast.length >= MAX_CAST} onClick={() => edit((s) => addMember(s, "teen", "شخص"))}>
        <Plus className="h-3 w-3" /> Add a person
      </button>
    </Section>
  );
}

function Member({ skit, member: m, edit, disabled }: PartProps & { member: SkitMember }) {
  const set = (patch: Partial<SkitMember>) => edit((s) => setMember(s, m.id, patch));
  const setLook = (patch: Partial<CharacterLook>) => m.look && set({ look: { ...m.look, ...patch } });
  const taken = skit.cast.some((x) => x.id !== m.id && !x.look);
  const voices = engineVoices();
  const person = (id: string, label: string, look?: CharacterLook, off = false) => {
    const on = JSON.stringify(look) === JSON.stringify(m.look);
    return (
      <button key={id} type="button" title={label} aria-label={label} aria-pressed={on} disabled={disabled || off} onClick={() => edit((s) => castAs(s, m.id, id))} className={`rounded border p-0.5 disabled:opacity-30 ${on ? "border-accent" : "border-edge hover:border-accent"}`}>
        <PersonThumb look={look} className="h-12 w-9" />
      </button>
    );
  };
  return (
    <div className="mt-2 space-y-2">
      <div role="group" aria-label={`Who plays ${m.name}`} className="flex flex-wrap gap-1">
        {person("presenter", "The presenter", undefined, taken)}
        {PEOPLE.map((p) => person(p.id, p.label, p.look))}
      </div>
      {m.look ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["age", "Age"],
                ["build", "Build"],
                ["hair", "Hair"],
                ["head", "On the head"],
                ["beard", "Beard"],
                ["outfit", "Clothes"],
                ["prop", "In the hand"],
              ] as const
            ).map(([key, label]) => (
              <Pick key={key} label={label} value={m.look![key] as string} options={LOOK_OPTIONS[key]} disabled={disabled} onChange={(v) => setLook({ [key]: v })} />
            ))}
          </div>
          <Swatches label="Skin" value={String(m.look.skin)} options={SKINS.map((hex, i) => ({ id: String(i), label: `Skin ${i + 1}`, hex }))} disabled={disabled} onPick={(id) => setLook({ skin: Number(id) })} />
          <Swatches label="Hair" value={m.look.hairColor} options={HAIR_COLORS} disabled={disabled} onPick={(hairColor) => setLook({ hairColor })} />
          <Swatches label="Clothes" value={m.look.color} options={LOOK_COLORS} disabled={disabled} onPick={(color) => setLook({ color })} />
          <Swatches label="Second color" value={m.look.color2} options={LOOK_COLORS} disabled={disabled} onPick={(color2) => setLook({ color2 })} />
          {m.look.head !== "none" ? <Swatches label="On the head" value={m.look.headColor} options={LOOK_COLORS} disabled={disabled} onPick={(headColor) => setLook({ headColor })} /> : null}
          <div className="flex gap-4">
            <Check label="Glasses" checked={m.look.glasses} disabled={disabled} onChange={(glasses) => setLook({ glasses })} />
            <Check label="Eyelashes" checked={m.look.lashes} disabled={disabled} onChange={(lashes) => setLook({ lashes })} />
          </div>
        </>
      ) : (
        <>
          <Pick
            label="Shown as"
            value={m.asOnStage ? "stage" : "cartoon"}
            options={[
              { id: "cartoon", label: "Their Cartoon version, which talks and moves" },
              { id: "stage", label: "The picture on the stage; a photo only sways" },
            ]}
            disabled={disabled}
            onChange={(v) => set({ asOnStage: v === "stage" ? true : undefined })}
          />
          <Pick label="Acting style" value={m.style} options={TALK_STYLES.map((id) => ({ id, label: TALK_PRESETS[id].label }))} disabled={disabled} onChange={(style) => set({ style })} />
        </>
      )}
      <Range label="How lively" value={m.energy} min={0} max={1} step={0.1} disabled={disabled} onCommit={(energy) => set({ energy })} />
      {voices.length > 1 || m.voice.engine ? (
        <Pick
          label="Voice"
          value={m.voice.engine ?? ""}
          options={[{ id: "", label: "The lesson's narrator" }, ...[...new Set([...voices, ...(m.voice.engine ? [m.voice.engine] : [])])].map((v) => ({ id: v, label: v }))]}
          disabled={disabled}
          onChange={(engine) => set({ voice: { pitch: m.voice.pitch, pace: m.voice.pace, ...(engine ? { engine } : {}) } })}
        />
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Range label="Higher or lower voice" value={m.voice.pitch} min={PITCH.min} max={PITCH.max} step={0.5} disabled={disabled} onCommit={(pitch) => set({ voice: { ...m.voice, pitch } })} />
        <Range label="Pace" value={m.voice.pace} min={PACE.min} max={PACE.max} step={0.05} unit="×" disabled={disabled} onCommit={(pace) => set({ voice: { ...m.voice, pace } })} />
      </div>
    </div>
  );
}

function Swatches({ label, value, options, disabled, onPick }: { label: string; value: string; options: { id: string; label: string; hex: string }[]; disabled: boolean; onPick: (id: string) => void }) {
  return (
    <div role="group" aria-label={`${label} color`} className="flex flex-wrap items-center gap-1">
      <span className="w-20 text-ink-muted">{label}</span>
      {options.map((o) => (
        <button key={o.id} type="button" title={o.label} aria-label={o.label} aria-pressed={value === o.id} disabled={disabled} onClick={() => onPick(o.id)} style={{ background: o.hex }} className={`h-4 w-4 rounded-full border border-edge disabled:opacity-40 ${value === o.id ? "ring-2 ring-accent" : ""}`} />
      ))}
    </div>
  );
}

function Lines({ skit, edit, disabled }: PartProps) {
  const { scene, timeMs, setTimeMs } = useStudioScene();
  const [openId, setOpenId] = useState<string | null>(null);
  const spans = useMemo(() => new Map((scene ? lineSpans(scene) : []).map((s) => [s.id, s])), [scene]);
  const now = [...spans.values()].filter((s) => s.startMs <= timeMs).pop()?.id;
  const cast = skit.cast.map((m) => ({ id: m.id, label: m.name }));
  return (
    <Section title={`Lines (${skit.lines.length})`}>
      {skit.lines.map((l, i) => {
        const who = skit.cast.find((m) => m.id === l.who)!;
        const set = (patch: Partial<SkitLine>) => edit((s) => setLine(s, l.id, patch));
        const span = spans.get(l.id);
        return (
          <div key={l.id} data-skit-line={l.id} className={`rounded border p-1.5 ${now === l.id ? "border-accent" : "border-edge"}`} style={{ borderInlineStartWidth: 4, borderInlineStartColor: who.look ? lookColor(who.look.color) : "var(--accent)" }}>
            <div className="flex items-center gap-0.5">
              <button type="button" className={icon} aria-label={`Go to line ${i + 1}`} disabled={!span} onClick={() => span && setTimeMs(span.startMs + 1)}>
                <Play className="h-3 w-3" />
              </button>
              <span dir="auto" className="mr-auto truncate text-ink">
                {who.name} <span className="text-ink-muted">· {BEATS.find((b) => b.id === l.beat)!.label}</span>
              </span>
              <button type="button" className={icon} aria-label={`Move line ${i + 1} up`} disabled={disabled || i === 0} onClick={() => edit((s) => moveLine(s, l.id, -1))}>
                <ArrowUp className="h-3 w-3" />
              </button>
              <button type="button" className={icon} aria-label={`Move line ${i + 1} down`} disabled={disabled || i === skit.lines.length - 1} onClick={() => edit((s) => moveLine(s, l.id, 1))}>
                <ArrowDown className="h-3 w-3" />
              </button>
              <button type="button" className={icon} aria-label={`Add a line after line ${i + 1}`} disabled={disabled || skit.lines.length >= MAX_LINES} onClick={() => edit((s) => addLine(s, l.id))}>
                <Plus className="h-3 w-3" />
              </button>
              <button type="button" className={icon} aria-label={`Remove line ${i + 1}`} disabled={disabled} onClick={() => edit((s) => removeLine(s, l.id))}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <LineText label={`Line ${i + 1}`} value={l.text} disabled={disabled} onCommit={(text) => set({ text })} />
            <button type="button" className="mt-1 text-accent underline-offset-2 hover:underline" aria-expanded={openId === l.id} onClick={() => setOpenId(openId === l.id ? null : l.id)}>
              {openId === l.id ? "Less" : "Who, mood and moves"}
            </button>
            {openId === l.id ? (
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Pick label="Said by" value={l.who} options={cast} disabled={disabled} onChange={(id) => set({ who: id })} />
                <Pick label="What it does" value={l.beat} options={BEATS} disabled={disabled} onChange={(beat) => set({ beat })} />
                <Pick label="Mood" value={l.emotion} options={EMOTIONS} disabled={disabled} onChange={(emotion) => set({ emotion })} />
                <Pick label="Hands" value={l.gesture} options={GESTURES} disabled={disabled} onChange={(gesture) => set({ gesture })} />
                <Pick label="Said to" value={l.to} options={[{ id: "partner", label: "The others" }, { id: "viewer", label: "The viewer" }]} disabled={disabled} onChange={(to) => set({ to })} />
                <Range label="Quiet after it" value={l.pauseMs / 1000} min={0} max={5} step={0.1} unit=" s" disabled={disabled} onCommit={(s) => set({ pauseMs: Math.round(s * 1000) })} />
                {skit.sounds === false ? null : <ReactionPick label="Sound after it" value={l.sound} disabled={disabled} onChange={(sound) => set({ sound })} />}
              </div>
            ) : null}
          </div>
        );
      })}
      <button type="button" className={btn} disabled={disabled || skit.lines.length >= MAX_LINES} onClick={() => edit((s) => addLine(s))}>
        <Plus className="h-3 w-3" /> Add a line
      </button>
    </Section>
  );
}

/** What is said, in a box that fits it. Saves when it is left. */
function LineText({ label, value, disabled, onCommit }: { label: string; value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const text = draft ?? value;
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = "auto";
    box.current.style.height = `${box.current.scrollHeight + 2}px`;
  }, [text]);
  return (
    <textarea
      ref={box}
      aria-label={label}
      dir="auto"
      rows={1}
      maxLength={600}
      className={`${field} resize-none`}
      value={text}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
    />
  );
}

function Script({ skit, edit, disabled }: PartProps) {
  const [text, setText] = useState<string | null>(null);
  const [topic, setTopic] = useState("");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const put = () => {
    const made = withScript(skit, text ?? "", () => newId("line"));
    if ("problem" in made) return setSaid({ ok: false, text: made.problem });
    edit(() => made.skit);
    setText(null);
    setSaid({ ok: true, text: `${made.skit.lines.length} lines are in the scene.` });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(writingBrief(skit, skitTemplate(skit.templateId) ?? OWN_SHAPE, topic));
      setSaid({ ok: true, text: "Copied. Paste the dialogue you get back in the box above." });
    } catch {
      setSaid({ ok: false, text: "The brief could not be copied." });
    }
  };
  return (
    <Section title="Whole script as text" open={!skit.lines.length}>
      <p className="text-ink-muted">One line each: name: what they say. In brackets: a mood (بيضحك), the joke [إفيه], the information [معلومة], or (للكاميرا).</p>
      <textarea aria-label="Whole script" dir="auto" rows={8} className={`${field} font-mono`} value={text ?? scriptText(skit)} disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <button type="button" className={btn} disabled={disabled || text === null} onClick={put}>
        Put this script in the scene
      </button>
      <label className="block">
        <span className="text-ink-muted">Topic of a new script</span>
        <input aria-label="Topic of a new script" dir="auto" className={field} value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} />
      </label>
      <button type="button" className={btn} onClick={copy}>
        <ClipboardCopy className="h-3 w-3" /> Copy the writing brief
      </button>
      <p className="text-ink-muted">The brief asks any writing assistant for a dialogue in this scene&apos;s shape, with these people.</p>
      {said ? (
        <p role={said.ok ? "status" : "alert"} dir="auto" className={said.ok ? "text-ink" : "text-danger"}>
          {said.text}
        </p>
      ) : null}
    </Section>
  );
}
