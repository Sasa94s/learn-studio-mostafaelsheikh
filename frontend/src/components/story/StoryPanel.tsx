"use client";

/**
 * The Picture story panel: a script becomes shots, one for each sentence, with a figure that acts
 * it, props, a place, a key phrase and numbers. The rules choose; the author changes anything by
 * hand, and the rules leave those parts alone. Every change is one undoable step; the timeline, the
 * voice and the picture follow it. See docs/Picture-Stories.md.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ClipboardCopy, Lightbulb, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { ManifestStory, ShotFigure, ShotNumber, ShotPart, ShotPhrase, ShotProp, Story, StoryShot } from "@/types/story";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { Check, Pick, Range, Section, Words, btn, field } from "@/components/cinema/fields";
import { drawStory } from "@/lib/story/draw";
import { STORY_PARTS, optionOf, standIns } from "@/lib/story/parts";
import { stillSpans, storyAdvice, storyData, storyStateAt } from "@/lib/story/play";
import { wordsOf } from "@/lib/story/rules";
import { STORY_LEAD_MS, editStory, sceneFromStory } from "@/lib/story/scene";
import {
  BEATS,
  CHANGES,
  FEELINGS,
  MAX_FIGURES,
  MAX_PHRASE,
  MAX_PROPS,
  MAX_SHOTS,
  SHOT_PAUSE,
  SHOT_WORDS,
  SIDES,
  STILL_MS,
  STORY_PACE,
  STORY_SECONDS,
  addShot,
  chooseAgain,
  moveShot,
  newStory,
  phraseWord,
  removeShot,
  setShotPart,
  setShotPause,
  setShotText,
  setStory,
  splitShot,
  storyBrief,
  storyScript,
  withStoryScript,
} from "@/lib/story/story";
import { addScene, newId } from "@/lib/timeline";

type Edit = (fn: (story: Story) => Story) => void;
const icon = "rounded p-1 text-ink-muted hover:bg-raised hover:text-ink disabled:opacity-30";
const shotId = () => newId("shot");
const options = (list: readonly { id: string; label: string }[]) => list.map(({ id, label }) => ({ id, label }));

export function StoryPanel() {
  const { scene, video, setVideo, selectScene, setTimeMs, editScene, lesson, canEdit } = useStudioScene();
  const story = scene?.story;
  const data = useMemo(() => (scene && story ? storyData(scene, story) : null), [scene, story]);
  if (!scene) return <p className="text-xs text-ink-muted">Open a lesson and add a scene to make a picture story.</p>;

  const add = (made: Story) => {
    const next = sceneFromStory(made, { title: "Picture story", presetId: scene.presetId ?? lesson?.presetId });
    setVideo(addScene(video, next, video.scenes.findIndex((s) => s.id === scene.id) + 1));
    selectScene(next.id);
    setTimeMs(STORY_LEAD_MS);
  };
  const edit: Edit = (fn) => editScene((s) => editStory(s, fn));
  const waiting = standIns();

  return (
    <div className="space-y-3 text-xs" data-story-panel>
      {story && data ? (
        <>
          <p className="text-ink" data-story-summary>
            <span className="font-semibold">{data.shots.length} shots</span>
            <span className="text-ink-muted"> · about {Math.round((data.endMs - (data.shots[0]?.startMs ?? 0)) / 1000)} s</span>
          </p>
          {waiting.length ? <p className="text-ink-muted">The {waiting.join(" and the ")} are simple stand-in drawings until their own pieces are in the studio. The shots keep their choices when they arrive.</p> : null}
          <Advice data={data} onGo={(ms) => setTimeMs(ms)} />
          <Setting story={story} edit={edit} disabled={!canEdit} />
          <Shots story={story} data={data} edit={edit} disabled={!canEdit} />
          <Script story={story} edit={edit} disabled={!canEdit} />
        </>
      ) : (
        <Start disabled={!canEdit} onAdd={add} />
      )}
    </div>
  );
}

function Start({ disabled, onAdd }: { disabled: boolean; onAdd: (story: Story) => void }) {
  const [text, setText] = useState("");
  const [idea, setIdea] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const make = () => {
    const made = withStoryScript({ ...newStory(), idea: idea.trim() }, text, shotId);
    if ("problem" in made) return setProblem(made.problem);
    onAdd(made.story);
  };
  return (
    <>
      <p className="text-ink-muted">A narrator tells one idea without stopping, and every sentence gets its own picture: a simple figure that acts it, a prop that moves, and the key words. Paste the script; it comes as a new scene, and the narrator&apos;s voice is made by itself.</p>
      <label className="block">
        <span className="text-ink-muted">The idea, in a sentence</span>
        <input aria-label="The idea" dir="auto" className={field} value={idea} maxLength={240} disabled={disabled} onChange={(e) => setIdea(e.target.value)} />
      </label>
      <textarea aria-label="Script" dir="auto" rows={9} className={field} placeholder="كل جملة في سطر…" value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <p className="text-ink-muted">Optional marks: [رقم] or another kind at the start of a line, and « » around the words to show in the picture.</p>
      <button type="button" className={btn} disabled={disabled || !text.trim()} onClick={make}>
        <Plus className="h-3 w-3" /> Make the shots
      </button>
      <Brief story={{ ...newStory(), idea }} />
      {problem ? (
        <p role="alert" dir="auto" className="text-danger">
          {problem}
        </p>
      ) : null}
    </>
  );
}

function Brief({ story }: { story: Story }) {
  const [topic, setTopic] = useState("");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(storyBrief(story, topic));
      setSaid({ ok: true, text: "Copied. Paste the script you get back in the script box." });
    } catch {
      setSaid({ ok: false, text: "The brief could not be copied." });
    }
  };
  return (
    <>
      <label className="block">
        <span className="text-ink-muted">Topic of a new script</span>
        <input aria-label="Topic of a new script" dir="auto" className={field} value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} />
      </label>
      <button type="button" className={btn} onClick={copy}>
        <ClipboardCopy className="h-3 w-3" /> Copy the writing brief
      </button>
      <p className="text-ink-muted">The brief asks any writing assistant for a script in this shape. The studio sends nothing itself.</p>
      {said ? (
        <p role={said.ok ? "status" : "alert"} className={said.ok ? "text-ink" : "text-danger"}>
          {said.text}
        </p>
      ) : null}
    </>
  );
}

function Advice({ data, onGo }: { data: ManifestStory; onGo: (ms: number) => void }) {
  const list = useMemo(() => storyAdvice(data, { minSec: STORY_SECONDS.min, maxSec: STORY_SECONDS.max }), [data]);
  if (!list.length) return null;
  return (
    <ul aria-label="Advice" className="space-y-1 rounded border border-edge bg-raised p-2 text-ink">
      {list.slice(0, 6).map((a) => (
        <li key={a.text} className="flex gap-1.5">
          <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-accent" />
          <span>
            {a.text}{" "}
            {a.shot !== undefined && data.shots[a.shot] ? (
              <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => onGo(data.shots[a.shot!].startMs + 1)}>
                Go to shot {a.shot + 1}
              </button>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

interface PartProps {
  story: Story;
  edit: Edit;
  disabled: boolean;
}

function Setting({ story, edit, disabled }: PartProps) {
  const set = (patch: Parameters<typeof setStory>[1]) => edit((s) => setStory(s, patch));
  return (
    <Section title="Story" open={false}>
      <Words label="The idea" value={story.idea} max={240} lines={2} disabled={disabled} onCommit={(idea) => set({ idea })} />
      <div className="grid grid-cols-2 gap-2">
        <Pick label="The figure who plays everyone" value={optionOf(STORY_PARTS.figures.looks, story.lead).id} options={options(STORY_PARTS.figures.looks)} disabled={disabled} onChange={(lead) => set({ lead })} />
        <Pick label="The usual place" value={optionOf(STORY_PARTS.places.items, story.place).id} options={options(STORY_PARTS.places.items)} disabled={disabled} onChange={(place) => set({ place })} />
        <Pick label="Between shots" value={story.change} options={CHANGES} disabled={disabled} onChange={(change) => set({ change })} />
      </div>
      <Range label="Warn when the picture stands still longer than" value={story.maxStillMs / 1000} min={STILL_MS.min / 1000} max={STILL_MS.max / 1000} step={0.5} unit=" s" disabled={disabled} onCommit={(s) => set({ maxStillMs: Math.round(s * 1000) })} />
      <Range label="Longest sentence in one shot" value={story.maxWords} min={SHOT_WORDS.min} max={SHOT_WORDS.max} step={1} unit=" words" disabled={disabled} onCommit={(maxWords) => set({ maxWords })} />
      <Range label="The narrator's pace" value={story.pace} min={STORY_PACE.min} max={STORY_PACE.max} step={0.05} unit="×" disabled={disabled} onCommit={(pace) => set({ pace })} />
      <Check label="Running subtitles too" checked={story.subtitles} disabled={disabled} onChange={(subtitles) => set({ subtitles })} />
    </Section>
  );
}

/** A small picture of a shot at its end, drawn by the same code as the final picture. */
function ShotThumb({ data, index }: { data: ManifestStory; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    const shot = data.shots[index];
    if (!ctx || !shot) return;
    const { width: W, height: H } = ctx.canvas;
    ctx.clearRect(0, 0, W, H);
    const t = Math.max(shot.startMs, shot.untilMs - 1);
    drawStory(ctx, data, { ...storyStateAt(data, t), fade: undefined }, t, { x: 0, y: 0, w: W, h: H }, { theme: "light", font: "system-ui, sans-serif" });
  }, [data, index]);
  return <canvas ref={ref} width={192} height={108} aria-hidden className="h-[54px] w-24 shrink-0 rounded bg-raised" />;
}

function Shots({ story, data, edit, disabled }: PartProps & { data: ManifestStory }) {
  const { timeMs, setTimeMs } = useStudioScene();
  const [openId, setOpenId] = useState<string | null>(null);
  const timed = useMemo(() => new Map(data.shots.map((s, i) => [s.id, { shot: s, index: i }])), [data]);
  const still = useMemo(() => new Set(stillSpans(data).map((s) => data.shots[s.shot].id)), [data]);
  const now = [...data.shots].filter((s) => s.startMs <= timeMs).pop()?.id;
  return (
    <Section title={`Shots (${story.shots.length})`}>
      {story.shots.map((s, i) => {
        const at = timed.get(s.id);
        const sec = at ? (at.shot.untilMs - at.shot.startMs) / 1000 : 0;
        return (
          <div key={s.id} data-story-shot={s.id} data-beat={s.beat} className={`rounded border p-1.5 ${now === s.id ? "border-accent" : "border-edge"}`}>
            <div className="flex items-center gap-1">
              {at ? <ShotThumb data={data} index={at.index} /> : null}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-0.5">
                  <button type="button" className={icon} aria-label={`Go to shot ${i + 1}`} disabled={!at} onClick={() => at && setTimeMs(at.shot.startMs + 1)}>
                    <Play className="h-3 w-3" />
                  </button>
                  <span className="mr-auto truncate text-ink">
                    {i + 1} <span className="text-ink-muted">· {BEATS.find((b) => b.id === s.beat)!.label}{at ? ` · ${sec.toFixed(1)} s` : ""}</span>
                  </span>
                  {still.has(s.id) ? (
                    <span role="img" aria-label={`Shot ${i + 1} stands still too long`} title="The picture stands still too long here">
                      <AlertTriangle className="h-3 w-3 text-danger" />
                    </span>
                  ) : null}
                  <button type="button" className={icon} aria-label={`Move shot ${i + 1} up`} disabled={disabled || i === 0} onClick={() => edit((x) => moveShot(x, s.id, -1))}>
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button type="button" className={icon} aria-label={`Move shot ${i + 1} down`} disabled={disabled || i === story.shots.length - 1} onClick={() => edit((x) => moveShot(x, s.id, 1))}>
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button type="button" className={icon} aria-label={`Add a shot after shot ${i + 1}`} disabled={disabled || story.shots.length >= MAX_SHOTS} onClick={() => edit((x) => addShot(x, shotId, s.id))}>
                    <Plus className="h-3 w-3" />
                  </button>
                  <button type="button" className={icon} aria-label={`Remove shot ${i + 1}`} disabled={disabled} onClick={() => edit((x) => removeShot(x, s.id))}>
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
            <Sentence label={`Shot ${i + 1}`} value={s.text} disabled={disabled} onCommit={(text) => edit((x) => setShotText(x, s.id, text))} />
            <button type="button" className="mt-1 text-accent underline-offset-2 hover:underline" aria-expanded={openId === s.id} onClick={() => setOpenId(openId === s.id ? null : s.id)}>
              {openId === s.id ? "Less" : "Figure, props, place and words"}
            </button>
            {openId === s.id ? <ShotParts shot={s} index={i} edit={edit} disabled={disabled} /> : null}
          </div>
        );
      })}
      <button type="button" className={btn} disabled={disabled || story.shots.length >= MAX_SHOTS} onClick={() => edit((x) => addShot(x, shotId))}>
        <Plus className="h-3 w-3" /> Add a shot
      </button>
    </Section>
  );
}

/** A part's heading, with the way back to the rules when it was set by hand. */
function PartHead({ title, shot, part, edit, disabled }: { title: string; shot: StoryShot; part: ShotPart; edit: Edit; disabled: boolean }) {
  const mine = !!shot.byHand?.includes(part);
  return (
    <div className="flex items-center justify-between border-t border-edge pt-1.5">
      <span className="font-semibold text-ink">
        {title} <span className="font-normal text-ink-muted">{mine ? "· set by hand" : "· chosen by the rules"}</span>
      </span>
      {mine ? (
        <button type="button" className={icon} aria-label={`Let the rules choose the ${title.toLowerCase()} again`} title="Let the rules choose again" disabled={disabled} onClick={() => edit((x) => chooseAgain(x, shot.id, part))}>
          <RotateCcw className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
}

function ShotParts({ shot, index, edit, disabled }: { shot: StoryShot; index: number; edit: Edit; disabled: boolean }) {
  const parts = STORY_PARTS;
  const words = wordsOf(shot.text);
  const wordOptions = words.map((w, i) => ({ id: String(i), label: i === 0 ? `With the shot (${w})` : `On "${w}"` }));
  const onWord = (label: string, value: number, change: (word: number) => void) => (wordOptions.length ? <Pick label={label} value={String(Math.min(value, words.length - 1))} options={wordOptions} disabled={disabled} onChange={(v) => change(Number(v))} /> : null);
  const set = (part: ShotPart, patch: Parameters<typeof setShotPart>[3]) => edit((x) => setShotPart(x, shot.id, part, patch));
  const setFigure = (i: number, patch: Partial<ShotFigure>) => set("figures", { figures: shot.figures.map((f, k) => (k === i ? { ...f, ...patch } : f)) });
  const setProp = (i: number, patch: Partial<ShotProp>) => set("props", { props: shot.props.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const setPhrase = (patch: Partial<ShotPhrase>) => shot.phrase && set("phrase", { phrase: { ...shot.phrase, ...patch } });
  const setNumber = (patch: Partial<ShotNumber>) => shot.number && set("number", { number: { ...shot.number, ...patch } });
  const n = index + 1;
  return (
    <div className="mt-1 space-y-2" data-story-parts>
      <PartHead title="What it does" shot={shot} part="beat" edit={edit} disabled={disabled} />
      <Pick label={`What shot ${n} does`} value={shot.beat} options={BEATS.map(({ id, label }) => ({ id, label }))} disabled={disabled} onChange={(beat) => set("beat", { beat })} />

      <PartHead title="Figures" shot={shot} part="figures" edit={edit} disabled={disabled} />
      {shot.figures.map((f, i) => (
        <div key={i} className="grid grid-cols-2 gap-2">
          <Pick label={`Figure ${i + 1}`} value={optionOf(parts.figures.looks, f.look).id} options={options(parts.figures.looks)} disabled={disabled} onChange={(look) => setFigure(i, { look })} />
          <Pick label="Does" value={optionOf(parts.figures.poses, f.pose).id} options={options(parts.figures.poses)} disabled={disabled} onChange={(pose) => setFigure(i, { pose })} />
          <Pick label="Feels" value={f.feeling} options={FEELINGS} disabled={disabled} onChange={(feeling) => setFigure(i, { feeling })} />
          <Pick label="Stands" value={f.side} options={SIDES} disabled={disabled} onChange={(side) => setFigure(i, { side })} />
          <button type="button" className={btn} disabled={disabled} onClick={() => set("figures", { figures: shot.figures.filter((_, k) => k !== i) })}>
            <Trash2 className="h-3 w-3" /> Remove figure {i + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        className={btn}
        disabled={disabled || shot.figures.length >= MAX_FIGURES}
        onClick={() => set("figures", { figures: [...shot.figures, { look: parts.figures.looks[0].id, pose: parts.figures.poses[0].id, feeling: "calm", side: SIDES.map((s) => s.id).find((id) => !shot.figures.some((f) => f.side === id)) ?? "middle" }] })}
      >
        <Plus className="h-3 w-3" /> Add a figure
      </button>

      <PartHead title="Props" shot={shot} part="props" edit={edit} disabled={disabled} />
      {shot.props.map((p, i) => {
        const kind = optionOf(parts.props.items, p.prop);
        return (
          <div key={i} className="grid grid-cols-2 gap-2">
            <Pick label={`Prop ${i + 1}`} value={kind.id} options={options(parts.props.items)} disabled={disabled} onChange={(prop) => setProp(i, { prop, motion: optionOf(parts.props.items, prop).motions[0].id })} />
            <Pick label="Moves" value={optionOf(kind.motions, p.motion).id} options={options(kind.motions)} disabled={disabled} onChange={(motion) => setProp(i, { motion })} />
            {onWord("Comes in", p.word, (word) => setProp(i, { word }))}
            <Pick label="Stands" value={p.side} options={SIDES} disabled={disabled} onChange={(side) => setProp(i, { side })} />
            <Check label="Has a face: a character of its own" checked={!!p.face} disabled={disabled} onChange={(on) => set("props", { props: shot.props.map((x, k) => (k !== i ? x : on ? { ...x, face: true } : { prop: x.prop, motion: x.motion, word: x.word, side: x.side })) })} />
            <button type="button" className={btn} disabled={disabled} onClick={() => set("props", { props: shot.props.filter((_, k) => k !== i) })}>
              <Trash2 className="h-3 w-3" /> Remove prop {i + 1}
            </button>
          </div>
        );
      })}
      <button type="button" className={btn} disabled={disabled || shot.props.length >= MAX_PROPS} onClick={() => set("props", { props: [...shot.props, { prop: parts.props.items[0].id, motion: parts.props.items[0].motions[0].id, word: 0, side: "left" }] })}>
        <Plus className="h-3 w-3" /> Add a prop
      </button>

      <PartHead title="Place" shot={shot} part="place" edit={edit} disabled={disabled} />
      <Pick label={`Place of shot ${n}`} value={optionOf(parts.places.items, shot.place).id} options={options(parts.places.items)} disabled={disabled} onChange={(place) => set("place", { place })} />

      <PartHead title="Key phrase" shot={shot} part="phrase" edit={edit} disabled={disabled} />
      {shot.phrase ? (
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2">
            <Words label="Words in the picture" value={shot.phrase.text} max={MAX_PHRASE} disabled={disabled} onCommit={(text) => (text.trim() ? setPhrase({ text: text.trim(), word: phraseWord(shot.text, text) || shot.phrase!.word, accent: wordsOf(text).length - 1 }) : set("phrase", { phrase: undefined }))} />
          </div>
          <Pick label="Look" value={optionOf(parts.phrases.looks, shot.phrase.look).id} options={options(parts.phrases.looks)} disabled={disabled} onChange={(look) => setPhrase({ look })} />
          {onWord("Comes in", shot.phrase.word, (word) => setPhrase({ word }))}
          <Pick label="Word in the second color" value={String(Math.min(shot.phrase.accent ?? 0, wordsOf(shot.phrase.text).length - 1))} options={wordsOf(shot.phrase.text).map((w, i) => ({ id: String(i), label: w }))} disabled={disabled} onChange={(v) => setPhrase({ accent: Number(v) })} />
          <button type="button" className={btn} disabled={disabled} onClick={() => set("phrase", { phrase: undefined })}>
            <Trash2 className="h-3 w-3" /> No phrase
          </button>
        </div>
      ) : (
        <button type="button" className={btn} disabled={disabled || !words.length} onClick={() => set("phrase", { phrase: { text: words.slice(0, 3).join(" "), look: parts.phrases.looks[0].id, word: 0, accent: Math.min(2, words.length - 1) } })}>
          <Plus className="h-3 w-3" /> Add a phrase
        </button>
      )}

      <PartHead title="Number" shot={shot} part="number" edit={edit} disabled={disabled} />
      {shot.number ? (
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Shown as" value={optionOf(parts.numbers.kinds, shot.number.kind).id} options={options(parts.numbers.kinds)} disabled={disabled} onChange={(kind) => setNumber({ kind })} />
          <Words label="Number" value={String(shot.number.value)} max={12} disabled={disabled} onCommit={(v) => Number.isFinite(Number(v)) && v.trim() !== "" && setNumber({ value: Number(v) })} />
          <Words label="What it counts" value={shot.number.unit} max={20} disabled={disabled} onCommit={(unit) => setNumber({ unit: unit.trim() })} />
          <Words label="Words under it" value={shot.number.label} max={MAX_PHRASE} disabled={disabled} onCommit={(label) => setNumber({ label: label.trim() })} />
          {onWord("Comes in", shot.number.word, (word) => setNumber({ word }))}
          <button type="button" className={btn} disabled={disabled} onClick={() => set("number", { number: undefined })}>
            <Trash2 className="h-3 w-3" /> No number
          </button>
        </div>
      ) : (
        <button type="button" className={btn} disabled={disabled} onClick={() => set("number", { number: { kind: parts.numbers.kinds[0].id, value: 1, unit: "", label: "", word: 0 } })}>
          <Plus className="h-3 w-3" /> Add a number
        </button>
      )}

      <div className="grid grid-cols-2 gap-2 border-t border-edge pt-1.5">
        <Range label="Quiet after it" value={shot.pauseMs / 1000} min={SHOT_PAUSE.min / 1000} max={SHOT_PAUSE.max / 1000} step={0.05} unit=" s" disabled={disabled} onCommit={(s) => edit((x) => setShotPause(x, shot.id, Math.round(s * 1000)))} />
        {words.length > 1 ? (
          <label className="block">
            <span className="text-ink-muted">Split into two shots</span>
            <select aria-label={`Split shot ${n} after a word`} className={field} value="" disabled={disabled} onChange={(e) => e.target.value && edit((x) => splitShot(x, shot.id, Number(e.target.value), shotId))}>
              <option value="">After…</option>
              {words.slice(0, -1).map((w, i) => (
                <option key={i} value={i + 1}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <button type="button" className={btn} disabled={disabled || !shot.byHand?.length} onClick={() => edit((x) => chooseAgain(x, shot.id))}>
        <RotateCcw className="h-3 w-3" /> Let the rules choose all of shot {n} again
      </button>
    </div>
  );
}

/** What the narrator says, in a box that fits it. Saves when it is left. */
function Sentence({ label, value, disabled, onCommit }: { label: string; value: string; disabled: boolean; onCommit: (v: string) => void }) {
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
      maxLength={400}
      className={`${field} mt-1 resize-none`}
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

function Script({ story, edit, disabled }: PartProps) {
  const [text, setText] = useState<string | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const put = () => {
    const made = withStoryScript(story, text ?? "", shotId);
    if ("problem" in made) return setSaid({ ok: false, text: made.problem });
    edit(() => made.story);
    setText(null);
    setSaid({ ok: true, text: `${made.story.shots.length} shots are in the story.` });
  };
  return (
    <Section title="Whole script as text" open={!story.shots.length}>
      <p className="text-ink-muted">One sentence a line. Optional: [رقم] or another kind at the start, and « » around the words to show in the picture. A sentence that did not change keeps its shot and its voice.</p>
      <textarea aria-label="Whole script" dir="auto" rows={8} className={`${field} font-mono`} value={text ?? storyScript(story)} disabled={disabled} onChange={(e) => setText(e.target.value)} />
      <button type="button" className={btn} disabled={disabled || text === null} onClick={put}>
        Put this script in the story
      </button>
      {said ? (
        <p role={said.ok ? "status" : "alert"} className={said.ok ? "text-ink" : "text-danger"}>
          {said.text}
        </p>
      ) : null}
      <Brief story={story} />
    </Section>
  );
}
