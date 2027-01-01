"use client";

/**
 * The Page walkthrough panel: explain web pages that move. Pick a template or start your own, give
 * each page its picture, then list the steps: type an address, open a page, move to a part, frame
 * it, click it, show a card. The studio adds the movement, the words on screen, the voice and the
 * sounds. Every change is one undoable step. See docs/Page-Walkthrough.md.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Lightbulb, Play, Plus, Trash2 } from "lucide-react";
import type { PageWalk, WalkAction, WalkCard, WalkPage, WalkStep } from "@/types/pageWalk";
import type { LocalMediaRef } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { Check, Pick, Range, Section, Words, btn, field, pressed } from "@/components/cinema/fields";
import { TALK_PRESETS, TALK_STYLES } from "@/lib/cinema/talkStyles";
import { getDesktopBridge } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { addScene } from "@/lib/timeline";
import { addPage, addStep, movePage, moveStep, removePage, removeStep, setPage, setStep } from "@/lib/walk/edit";
import { stepTitle } from "@/lib/walk/play";
import { editWalk, sceneFromWalk, sceneWalkTimes } from "@/lib/walk/scene";
import { WALK_TEMPLATES, ownWalk, walkFromTemplate, walkTemplate } from "@/lib/walk/templates";
import { ACTIONS, CARD_KINDS, COLORS, HOLD, LAYOUTS, MAX_ITEMS, MAX_PAGES, MAX_STEPS, PRESENTERS, WINDOWS, ZOOM, adviceFor, takesBox, takesPage } from "@/lib/walk/walk";
import { PartPicker } from "./PartPicker";

type Edit = (fn: (walk: PageWalk) => PageWalk) => void;
const icon = "rounded p-1 text-ink-muted hover:bg-raised hover:text-ink disabled:opacity-30";
const MAX_PICTURE_BYTES = 40 * 1024 * 1024;

export function WalkPanel() {
  const { scene, video, setVideo, selectScene, setTimeMs, editScene, lesson, canEdit } = useStudioScene();
  const walk = scene?.walk;
  const [choosing, setChoosing] = useState(false);
  if (!scene) return <p className="text-xs text-ink-muted">Open a lesson and add a scene to explain web pages step by step.</p>;

  const add = (made: PageWalk, title: string) => {
    const next = sceneFromWalk(made, { title, presetId: scene.presetId ?? lesson?.presetId });
    setVideo(addScene(video, next, video.scenes.findIndex((s) => s.id === scene.id) + 1));
    selectScene(next.id);
    setTimeMs(0);
    setChoosing(false);
  };
  const edit: Edit = (fn) => editScene((s) => editWalk(s, fn));

  return (
    <div className="space-y-3 text-xs" data-walk-panel>
      {walk && !choosing ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <p dir="auto" className="font-semibold text-ink">
              {walkTemplate(walk.templateId)?.title ?? "Your own walkthrough"}
            </p>
            <button type="button" className={btn} disabled={!canEdit} onClick={() => setChoosing(true)}>
              <Plus className="h-3 w-3" /> New walkthrough
            </button>
          </div>
          <Advice walk={walk} />
          <Look walk={walk} edit={edit} disabled={!canEdit} />
          <Pages walk={walk} edit={edit} disabled={!canEdit} />
          <Steps walk={walk} edit={edit} disabled={!canEdit} />
        </>
      ) : (
        <Templates disabled={!canEdit} onAdd={add} onBack={walk ? () => setChoosing(false) : undefined} />
      )}
    </div>
  );
}

function Templates({ disabled, onAdd, onBack }: { disabled: boolean; onAdd: (walk: PageWalk, title: string) => void; onBack?: () => void }) {
  return (
    <>
      <p className="text-ink-muted">
        Web pages that move while they are explained: an address is typed, the page opens, the picture moves to the part that matters and frames it. Pick one: it comes as a new scene that plays at once, with drawn pages until you give
        your own.
      </p>
      {onBack ? (
        <button type="button" className={btn} onClick={onBack}>
          Back to this scene
        </button>
      ) : null}
      <div role="group" aria-label="Page walkthrough templates" className="grid grid-cols-2 gap-2">
        {WALK_TEMPLATES.map((t) => (
          <button key={t.id} type="button" aria-label={t.label} disabled={disabled} onClick={() => onAdd(walkFromTemplate(t), t.title)} className="flex flex-col justify-start rounded border border-edge p-2 text-left hover:border-accent disabled:opacity-40">
            <span dir="auto" className="block font-semibold text-ink">
              {t.title}
            </span>
            <span className="block text-ink-muted">{t.label}</span>
            <span className="mt-0.5 block text-ink-muted">{t.use}</span>
            <span className="mt-1 block font-mono text-ink-muted">
              {t.steps.length} steps · {t.pages.length} pages
            </span>
          </button>
        ))}
        <button type="button" disabled={disabled} onClick={() => onAdd(ownWalk(), "Page walkthrough")} className="flex min-h-24 flex-col items-center justify-center gap-1 rounded border border-dashed border-edge p-2 text-ink hover:border-accent disabled:opacity-40">
          <Plus className="h-4 w-4 text-accent" /> Start your own
        </button>
      </div>
    </>
  );
}

function Advice({ walk }: { walk: PageWalk }) {
  const list = useMemo(() => adviceFor(walk), [walk]);
  if (!list.length) return null;
  return (
    <ul aria-label="Advice" className="space-y-1 rounded border border-edge bg-raised p-2 text-ink">
      {list.map((a) => (
        <li key={a} className="flex gap-1.5">
          <Lightbulb className="mt-0.5 h-3 w-3 shrink-0 text-accent" /> {a}
        </li>
      ))}
    </ul>
  );
}

interface PartProps {
  walk: PageWalk;
  edit: Edit;
  disabled: boolean;
}

function Look({ walk, edit, disabled }: PartProps) {
  const set = (patch: Partial<PageWalk>) => edit((w) => ({ ...w, ...patch }));
  return (
    <Section title="Look and sound">
      <Words label="Title over the page" value={walk.title} max={80} disabled={disabled} onCommit={(title) => set({ title })} />
      <div className="grid grid-cols-2 gap-2">
        <Pick label="Layout" value={walk.layout} options={LAYOUTS} disabled={disabled} onChange={(layout) => set({ layout })} />
        <Pick label="Page shown in" value={walk.window} options={WINDOWS} disabled={disabled} onChange={(window) => set({ window })} />
        <Pick label="Who explains" value={walk.presenter} options={PRESENTERS} disabled={disabled} onChange={(presenter) => set({ presenter })} />
        {walk.presenter !== "none" ? <Pick label="Acting style" value={walk.style} options={TALK_STYLES.map((id) => ({ id, label: TALK_PRESETS[id].label }))} disabled={disabled} onChange={(style) => set({ style })} /> : null}
      </div>
      <div role="group" aria-label="Color of frames and key words" className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-ink-muted">Frames and key words</span>
        {COLORS.map((c) => (
          <button key={c.id} type="button" className={pressed(walk.color === c.id)} aria-pressed={walk.color === c.id} disabled={disabled} onClick={() => set({ color: c.id })}>
            {c.label}
          </button>
        ))}
      </div>
      <Check label="Sounds on typing, clicks, new pages and new parts" checked={walk.sounds} disabled={disabled} onChange={(sounds) => set({ sounds })} />
      {walk.sounds ? <Range label="Level of the sounds" value={walk.soundLevel} min={0} max={1} step={0.05} disabled={disabled} onCommit={(soundLevel) => set({ soundLevel })} /> : null}
      <p className="text-ink-muted">Put *stars* around the words to remember: they are marked in what is read on screen.</p>
    </Section>
  );
}

function Pages({ walk, edit, disabled }: PartProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const [capturing, setCapturing] = useState<string | null>(null);

  /** Takes a picture of the page at the address the person typed, on this device. Only on a press. */
  const capture = async (p: WalkPage) => {
    const bridge = getDesktopBridge();
    if (!bridge?.pageCapture || capturing) return;
    setCapturing(p.id);
    setSaid(`Opening ${p.url} to take its picture…`);
    try {
      const shot = await bridge.pageCapture(p.url);
      const rec = await getMediaStore().putMedia(new Blob([copyBytes(shot.png)], { type: "image/png" }), { name: `${p.title}.png`, source: "step-capture", width: shot.width, height: shot.height });
      edit((w) => setPage(w, p.id, { media: { mediaId: rec.id, sha256: rec.sha256, durationMs: 0, mimeType: rec.mime, width: shot.width, height: shot.height } }));
      setSaid(null);
    } catch (err) {
      setSaid(`The picture was not taken: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCapturing(null);
    }
  };

  /** Keeps the pictures on this device; each becomes a page, or the picture of the page that asked. One Undo step. */
  const take = async (list: File[]) => {
    const refused: string[] = [];
    const store = getMediaStore();
    const into = target.current;
    target.current = null;
    const got: { title: string; media: LocalMediaRef }[] = [];
    for (const file of into ? list.slice(0, 1) : list) {
      if (!file.type.startsWith("image/") || file.size > MAX_PICTURE_BYTES) {
        refused.push(file.name);
        continue;
      }
      try {
        const bmp = await createImageBitmap(file);
        const size = { width: bmp.width, height: bmp.height };
        bmp.close();
        const rec = await store.putMedia(file, { name: file.name, source: "upload", ...size });
        got.push({ title: file.name.replace(/\.[^.]+$/, "").slice(0, 80), media: { mediaId: rec.id, sha256: rec.sha256, durationMs: 0, mimeType: rec.mime, ...size } });
      } catch {
        refused.push(file.name);
      }
    }
    if (got.length) edit((w) => (into ? setPage(w, into, { media: got[0].media }) : got.reduce((now, g) => addPage(now, { title: g.title, url: "", media: g.media }), w)));
    setSaid(refused.length ? `Not taken: ${refused.join(", ")}. A page's picture is a PNG, JPEG or WebP of up to 40 MB.` : null);
  };

  return (
    <Section title={`Pages (${walk.pages.length})`}>
      <p className="text-ink-muted">A page is a picture of it, as long as the page is. The pictures stay on this device.</p>
      <input
        ref={files}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        aria-label="Pictures of pages"
        onChange={(e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = "";
          void take(list);
        }}
      />
      {walk.pages.map((p, i) => (
        <div key={p.id} data-walk-page={p.id} className="rounded border border-edge p-1.5">
          <div className="flex items-center gap-1">
            <span className="font-mono text-ink-muted">{i + 1}</span>
            <span dir="auto" className="mr-auto min-w-0 truncate text-ink">
              {p.title} {p.media ? null : <span className="text-ink-muted">· drawn stand-in</span>}
            </span>
            <button type="button" className={icon} aria-label={`Move page ${i + 1} up`} disabled={disabled || i === 0} onClick={() => edit((w) => movePage(w, p.id, -1))}>
              <ArrowUp className="h-3 w-3" />
            </button>
            <button type="button" className={icon} aria-label={`Move page ${i + 1} down`} disabled={disabled || i === walk.pages.length - 1} onClick={() => edit((w) => movePage(w, p.id, 1))}>
              <ArrowDown className="h-3 w-3" />
            </button>
            <button type="button" className={icon} aria-label={`Remove page ${i + 1}`} title="Steps that open it will open nothing" disabled={disabled} onClick={() => edit((w) => removePage(w, p.id))}>
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
          <button type="button" className="mt-1 text-accent underline-offset-2 hover:underline" aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>
            {openId === p.id ? "Less" : "Name, address, picture and hidden parts"}
          </button>
          {openId === p.id ? <PageSettings page={p} edit={edit} disabled={disabled} onPicture={() => ((target.current = p.id), files.current?.click())} canCapture={!!getDesktopBridge()?.pageCapture && webAddress(p.url)} capturing={capturing === p.id} onCapture={() => void capture(p)} /> : null}
        </div>
      ))}
      <button type="button" className={btn} disabled={disabled || walk.pages.length >= MAX_PAGES} onClick={() => ((target.current = null), files.current?.click())}>
        <ImagePlus className="h-3 w-3" /> Add pages from pictures
      </button>{" "}
      <button type="button" className={btn} disabled={disabled || walk.pages.length >= MAX_PAGES} onClick={() => edit((w) => addPage(w, { title: `Page ${w.pages.length + 1}`, url: "" }))}>
        <Plus className="h-3 w-3" /> Add a drawn page
      </button>
      {said ? (
        <p role="alert" className="text-danger">
          {said}
        </p>
      ) : null}
    </Section>
  );
}

/** The picture's bytes in a buffer of their own, as a Blob takes them. */
function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(bytes.byteLength);
  out.set(bytes);
  return out;
}

/** Whether the address is a web address the app takes a picture of (http or https, no logins). */
function webAddress(text: string): boolean {
  try {
    const url = new URL(text.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

function PageSettings({ page, edit, disabled, onPicture, canCapture, capturing, onCapture }: { page: WalkPage; edit: Edit; disabled: boolean; onPicture: () => void; canCapture: boolean; capturing: boolean; onCapture: () => void }) {
  const set = (patch: Partial<WalkPage>) => edit((w) => setPage(w, page.id, patch));
  return (
    <div className="mt-2 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Words label="Name" value={page.title} max={80} disabled={disabled} onCommit={(title) => title.trim() && set({ title: title.trim() })} />
        <Words label="Address" value={page.url} max={200} disabled={disabled} onCommit={(url) => set({ url: url.trim() })} />
      </div>
      <button type="button" className={btn} disabled={disabled} onClick={onPicture}>
        <ImagePlus className="h-3 w-3" /> {page.media ? "Another picture" : "Give it a picture"}
      </button>
      {canCapture ? (
        <button type="button" className={btn} disabled={disabled || capturing} onClick={onCapture} title="Opens this address once, here, and keeps only its picture">
          {capturing ? "Taking the picture…" : "Take the picture of this address"}
        </button>
      ) : null}
      <p className="text-ink-muted">Drag over a part nobody should read, such as a name or a key. It is blurred in every frame.</p>
      <PartPicker page={page} label={`Hide a part of ${page.title}`} others={page.blurs} disabled={disabled || page.blurs.length >= 12} onPick={(box) => set({ blurs: [...page.blurs, box] })} />
      {page.blurs.length ? (
        <button type="button" className={btn} disabled={disabled} onClick={() => set({ blurs: page.blurs.slice(0, -1) })}>
          <Trash2 className="h-3 w-3" /> Show the last hidden part again ({page.blurs.length})
        </button>
      ) : null}
    </div>
  );
}

function Steps({ walk, edit, disabled }: PartProps) {
  const { scene, timeMs, setTimeMs } = useStudioScene();
  const [openId, setOpenId] = useState<string | null>(null);
  const times = useMemo(() => new Map((scene ? sceneWalkTimes(scene).steps : []).map((t) => [t.id, t])), [scene]);
  const now = [...times.values()].filter((t) => t.startMs <= timeMs).pop()?.id;
  const pages = walk.pages.map((p) => ({ id: p.id, label: p.title }));
  let part = 0;
  return (
    <Section title={`Steps (${walk.steps.length})`}>
      {walk.steps.map((s, i) => {
        const set = (patch: Partial<WalkStep>) => edit((w) => setStep(w, s.id, patch));
        const at = times.get(s.id);
        if (s.part) part++;
        const open = openId === s.id;
        // The page a step works on: the one it opens, or the last one opened before it.
        const on = walk.pages.find((p) => p.id === [...walk.steps.slice(0, i + (s.action === "click" ? 0 : 1))].reverse().find((x) => x.page)?.page);
        return (
          <div key={s.id} data-walk-step={s.id} className={`rounded border p-1.5 ${now === s.id ? "border-accent" : "border-edge"}`}>
            {s.part ? (
              <p dir="auto" className="mb-1 font-semibold text-accent">
                {part}. {s.part}
              </p>
            ) : null}
            <div className="flex items-center gap-0.5">
              <button type="button" className={icon} aria-label={`Go to step ${i + 1}`} disabled={!at} onClick={() => at && setTimeMs(at.startMs + 1)}>
                <Play className="h-3 w-3" />
              </button>
              <span dir="auto" className="mr-auto min-w-0 truncate text-ink">
                <span className="font-mono text-ink-muted">{i + 1}</span> {stepTitle(walk, s)}
              </span>
              <button type="button" className={icon} aria-label={`Move step ${i + 1} up`} disabled={disabled || i === 0} onClick={() => edit((w) => moveStep(w, s.id, -1))}>
                <ArrowUp className="h-3 w-3" />
              </button>
              <button type="button" className={icon} aria-label={`Move step ${i + 1} down`} disabled={disabled || i === walk.steps.length - 1} onClick={() => edit((w) => moveStep(w, s.id, 1))}>
                <ArrowDown className="h-3 w-3" />
              </button>
              <button type="button" className={icon} aria-label={`Add a step after step ${i + 1}`} disabled={disabled || walk.steps.length >= MAX_STEPS} onClick={() => edit((w) => addStep(w, "talk", s.id))}>
                <Plus className="h-3 w-3" />
              </button>
              <button type="button" className={icon} aria-label={`Remove step ${i + 1}`} disabled={disabled} onClick={() => edit((w) => removeStep(w, s.id))}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <SayText label={`What step ${i + 1} says`} value={s.say} disabled={disabled} onCommit={(say) => set({ say })} />
            <button type="button" className="mt-1 text-accent underline-offset-2 hover:underline" aria-expanded={open} onClick={() => setOpenId(open ? null : s.id)}>
              {open ? "Less" : "What it does"}
            </button>
            {open ? (
              <div className="mt-1 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Pick label="It does" value={s.action} options={ACTIONS} disabled={disabled} onChange={(action: WalkAction) => set({ action })} />
                  {takesPage(s.action) ? (
                    <Pick label={s.action === "click" ? "Then opens" : "Page"} value={s.page ?? ""} options={[{ id: "", label: s.action === "click" ? "Nothing" : "Pick a page" }, ...pages]} disabled={disabled} onChange={(page) => set({ page: page || undefined })} />
                  ) : null}
                </div>
                <Words label="A numbered part of the video starts here, called" value={s.part ?? ""} max={80} disabled={disabled} onCommit={(v) => set({ part: v.trim() || undefined })} />
                {takesBox(s.action) && on ? (
                  <>
                    <p className="text-ink-muted">Drag over the part of {on.title} this step {s.action === "look" ? "moves to" : s.action === "click" ? "clicks" : "frames"}.</p>
                    <PartPicker page={on} label={`Part of the page for step ${i + 1}`} value={s.box} disabled={disabled} onPick={(box) => set({ box })} />
                    {s.box ? <Range label="How close (1 fits the part by itself)" value={s.zoom ?? 1} min={ZOOM.min} max={ZOOM.max} step={0.1} unit="×" disabled={disabled} onCommit={(zoom) => set({ zoom: zoom > 1 ? zoom : undefined })} /> : null}
                  </>
                ) : null}
                {takesBox(s.action) && !on ? <p className="text-danger">Open a page in a step before this one.</p> : null}
                {s.action === "box" ? <Words label="Tag on the frame" value={s.label ?? ""} max={60} disabled={disabled} onCommit={(label) => set({ label: label.trim() || undefined })} /> : null}
                {s.action === "card" && s.card ? <CardSettings card={s.card} disabled={disabled} onChange={(card) => set({ card })} /> : null}
                <Range label="Quiet after it" value={s.holdMs / 1000} min={HOLD.min / 1000} max={HOLD.max / 1000} step={0.05} unit=" s" disabled={disabled} onCommit={(v) => set({ holdMs: Math.round(v * 1000) })} />
              </div>
            ) : null}
          </div>
        );
      })}
      <div role="group" aria-label="Add a step" className="flex flex-wrap gap-1">
        {ACTIONS.map((a) => (
          <button key={a.id} type="button" className={btn} disabled={disabled || walk.steps.length >= MAX_STEPS} onClick={() => edit((w) => addStep(w, a.id))}>
            <Plus className="h-3 w-3" /> {a.label}
          </button>
        ))}
      </div>
    </Section>
  );
}

const CARD_HELP: Record<WalkCard["kind"], string> = {
  title: "The first row is a line under the title.",
  list: "One row each. Start a row with + for a tick or - for a cross.",
  flow: "One row for each box, in order. + or - marks a box.",
  compare: "Each row: left | right. The first row names the two columns.",
  number: "First row: the number, such as 200 ms. Second row: what it is.",
  bars: "Each row: name | value.",
  code: "One row for each line of code.",
  recap: "Shows every page again. Rows, if any, replace the pages' names.",
};

function CardSettings({ card, disabled, onChange }: { card: WalkCard; disabled: boolean; onChange: (card: WalkCard) => void }) {
  return (
    <div className="space-y-2 rounded border border-edge p-1.5">
      <Pick label="Card" value={card.kind} options={CARD_KINDS} disabled={disabled} onChange={(kind) => onChange({ ...card, kind })} />
      <Words label="Card title" value={card.title} max={120} disabled={disabled} onCommit={(title) => onChange({ ...card, title })} />
      <Words label="Card rows" value={card.items.join("\n")} max={1400} lines={4} disabled={disabled} onCommit={(v) => onChange({ ...card, items: v.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, MAX_ITEMS) })} />
      <p className="text-ink-muted">{CARD_HELP[card.kind]}</p>
    </div>
  );
}

/** What is said, in a box that fits it. Saves when it is left. */
function SayText({ label, value, disabled, onCommit }: { label: string; value: string; disabled: boolean; onCommit: (v: string) => void }) {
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
      placeholder="What is said (leave empty for a silent step)"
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
