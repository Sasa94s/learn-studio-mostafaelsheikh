"use client";

import React, { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, FileText, FileUp, Film, FolderOpen, Trash2 } from "lucide-react";
import type { DraftMedia, PostDraft, SocialAccount, TargetSettings, VideoPrivacy } from "@/types/social";
import { Modal } from "@/components/project/ProjectDialogs";
import { X_TEXT, YOUTUBE_CATEGORIES, platformInfo, platformLabel, textCount, xLength, xShareUrl } from "@/lib/social/limits";
import { articleParts, defaultTarget, describeUnit, type TargetPlan } from "@/lib/social/plan";
import { PlaylistPicker } from "./PlaylistPicker";
import type { Social } from "./useSocial";
import { Check, PlatformMark, TimeInput, card, field, ghost, linkButton, primary, showTime, suggestedTime } from "./ui";

export interface Preparing {
  id: string;
  label: string;
  /** 0..1, or null while it waits. */
  progress: number | null;
}

interface Props {
  draft: PostDraft;
  onDraft: (fn: (d: PostDraft) => PostDraft) => void;
  accounts: SocialAccount[];
  plans: TargetPlan[];
  preparing: Preparing[];
  onCancelPreparing: () => void;
  onFiles: (files: File[]) => void;
  /** Adds a subtitle file to a video. */
  onCaptions: (mediaId: string, file: File) => void;
  social: Social;
  onPickProject: () => void;
  onAccounts: () => void;
  /** Missing on the website: posts are written here and published in the Mac app. */
  onPublish?: () => Promise<boolean>;
  publishing: boolean;
  onClear: () => void;
}

const TIME_ZONE = typeof Intl === "undefined" ? "" : Intl.DateTimeFormat().resolvedOptions().timeZone;

function MediaRow({ item, first, last, onChange, onCaptions, onMove, onRemove }: { item: DraftMedia; first: boolean; last: boolean; onChange: (patch: Partial<DraftMedia>) => void; onCaptions: (file: File) => void; onMove: (by: 1 | -1) => void; onRemove: () => void }) {
  return (
    <li className="flex gap-3 rounded-lg border border-line p-2">
      <div className="relative flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded bg-ground">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {item.thumb ? <img src={item.thumb} alt="" className="h-full w-full object-contain" /> : item.kind === "document" ? <FileText className="h-5 w-5 text-ink-muted" /> : <Film className="h-5 w-5 text-ink-muted" />}
        {item.kind === "video" && <span className="absolute bottom-1 end-1 rounded bg-black/70 px-1 text-[10px] text-white">{item.durationMs ? `${Math.round(item.durationMs / 1000)} s` : "Video"}</span>}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center gap-1">
          <span className="truncate text-ink-muted" dir="auto" title={item.name}>{item.name}</span>
          <span className="ms-auto" />
          <button type="button" className={linkButton} disabled={first} aria-label={`Move ${item.name} up`} onClick={() => onMove(-1)}><ArrowUp className="h-3.5 w-3.5" /></button>
          <button type="button" className={linkButton} disabled={last} aria-label={`Move ${item.name} down`} onClick={() => onMove(1)}><ArrowDown className="h-3.5 w-3.5" /></button>
          <button type="button" className={linkButton} aria-label={`Remove ${item.name}`} onClick={onRemove}><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
        {item.kind === "video" && <input className={field} dir="auto" maxLength={255} value={item.title} onChange={(e) => onChange({ title: e.target.value })} aria-label="Video title" placeholder="Video title (YouTube, Facebook and LinkedIn)" />}
        <input className={field} dir="auto" maxLength={2000} value={item.caption} onChange={(e) => onChange({ caption: e.target.value })} aria-label="Caption" placeholder="Caption (optional)" />
        {item.kind === "image" && <input className={field} dir="auto" maxLength={1000} value={item.alt} onChange={(e) => onChange({ alt: e.target.value })} aria-label="Description for blind readers" placeholder="Describe the picture for blind readers (optional)" />}
        {item.kind === "video" &&
          (item.captions ? (
            <p className="flex items-center gap-2 text-ink-muted">
              <span className="min-w-0 truncate" dir="auto">Subtitles ({item.captions.lang}): {item.captions.name}</span>
              <button type="button" className={linkButton} onClick={() => onChange({ captions: undefined })}>Remove</button>
            </p>
          ) : (
            <label className="block text-ink-muted">
              Subtitles for YouTube and Bluesky (optional){" "}
              <input
                type="file"
                accept=".vtt,.srt"
                aria-label={`Subtitles for ${item.name}`}
                className="max-w-full"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onCaptions(file);
                  e.target.value = "";
                }}
              />
            </label>
          ))}
      </div>
    </li>
  );
}

function TargetCard({ account, settings: s, draft, plan, social, onChange }: { social: Social; account: SocialAccount; settings: TargetSettings; draft: PostDraft; plan: TargetPlan | undefined; onChange: (patch: Partial<TargetSettings>) => void }) {
  const [open, setOpen] = useState(false);
  const { platform } = account;
  const info = platformInfo(platform);
  const text = s.text ?? draft.text;
  const count = textCount(account, text);
  const article = platform === "wordpress" || platform === "dev";
  const pictures = draft.media.filter((m) => m.kind === "image");
  const hasCaptions = draft.media.some((m) => m.caption.trim());
  /** Nothing is wrong yet with a post that was not started. */
  const empty = !draft.text.trim() && !draft.media.length;
  return (
    <section className={`${card} ${plan?.errors.length && !empty ? "border-danger" : ""}`} aria-label={`${platformLabel(platform)}: ${account.name}`}>
      <div className="flex items-center gap-2">
        <input type="checkbox" aria-label={`Post to ${platformLabel(platform)}, ${account.name}`} checked={s.on} onChange={(e) => onChange({ on: e.target.checked })} />
        <PlatformMark platform={platform} />
        <div className="min-w-0">
          <div className="font-semibold">{platformLabel(platform)}</div>
          <div className="truncate text-ink-muted" dir="auto">{account.name}</div>
        </div>
        {s.on && <button type="button" className={`ms-auto ${linkButton}`} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide settings" : "Settings"}</button>}
      </div>

      {s.on && plan && (
        <div className="mt-2 space-y-1">
          <ol className="space-y-0.5 text-ink-body">
            {plan.units.map((u, i) => (
              <li key={u.id}>
                {plan.units.length > 1 ? `${i + 1}. ` : ""}
                {describeUnit(u)}
                {u.title ? <>: <span dir="auto">{u.title}</span></> : ""}
                {u.kind === "video" && platform === "instagram" ? " (Reel)" : ""}
              </li>
            ))}
          </ol>
          <p className="text-ink-muted">
            {plan.at === null ? "As soon as you publish" : showTime(plan.at)}
            {` · ${count.used} / ${count.max}${platform === "youtube" ? " bytes" : ""}`}
          </p>
          {!empty && plan.errors.map((e) => <p key={e} className="text-danger">{e}</p>)}
          {plan.notes.map((n) => <p key={n} className="text-ink-muted">{n}</p>)}
        </div>
      )}

      {s.on && open && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <div>
            <Check label="Different text here" checked={s.text !== null} onChange={(on) => onChange({ text: on ? draft.text : null })} />
            {s.text !== null && <textarea className={`${field} mt-1`} rows={3} dir="auto" aria-label={`Text for ${platformLabel(platform)}`} value={s.text} onChange={(e) => onChange({ text: e.target.value })} />}
          </div>
          <div>
            <Check label="Different time here" checked={s.at !== null} onChange={(on) => onChange({ at: on ? draft.at ?? suggestedTime() : null })} />
            {s.at !== null && <TimeInput label={`Time for ${platformLabel(platform)}`} value={s.at} onChange={(at) => onChange({ at })} />}
          </div>
          {draft.media.length > 0 && (
            <fieldset>
              <legend className="mb-1 font-medium text-ink-muted">What goes here</legend>
              <div className="flex flex-wrap gap-2">
                {draft.media.map((m) => {
                  const on = !s.without.includes(m.id);
                  const never = platform === "youtube" ? m.kind !== "video" : platform === "dev" || (m.kind === "document" && !info.documents);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={on && !never}
                      disabled={never}
                      title={never ? `${info.label} does not take this file` : m.name}
                      aria-label={m.name}
                      onClick={() => onChange({ without: on ? [...s.without, m.id] : s.without.filter((x) => x !== m.id) })}
                      className={`h-12 w-16 overflow-hidden rounded border bg-ground ${on && !never ? "border-accent ring-1 ring-accent" : "border-line opacity-40"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {m.thumb ? <img src={m.thumb} alt="" className="h-full w-full object-contain" /> : m.kind === "document" ? <FileText className="mx-auto h-4 w-4" /> : <Film className="mx-auto h-4 w-4" />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}
          {!info.captions && platform !== "dev" && hasCaptions && (
            <Check label={`Add the captions to the text (${platformLabel(platform)} has no caption per picture)`} checked={s.captionsInText} onChange={(captionsInText) => onChange({ captionsInText })} />
          )}
          {platform === "instagram" && <Check label="Show a Reel in the feed too" checked={s.shareToFeed} onChange={(shareToFeed) => onChange({ shareToFeed })} />}
          {(platform === "telegram" || platform === "discord") && <Check label="Arrives without a sound" checked={s.silent} onChange={(silent) => onChange({ silent })} />}
          {(platform === "mastodon" || platform === "linkedin") && (
            <label className="block">
              <span className="text-ink-muted">Who sees it</span>
              <select className={field} value={platform === "linkedin" && s.privacy === "unlisted" ? "private" : s.privacy} onChange={(e) => onChange({ privacy: e.target.value as VideoPrivacy })}>
                <option value="public">Everyone</option>
                {platform === "mastodon" && <option value="unlisted">Everyone, but not in public timelines</option>}
                <option value="private">{platform === "mastodon" ? "Followers only" : "Connections only"}</option>
              </select>
            </label>
          )}
          {platform === "mastodon" && (
            <label className="block">
              <span className="text-ink-muted">Hide it behind a line, such as &quot;Quiz answer&quot; (optional)</span>
              <input className={field} dir="auto" maxLength={200} value={s.spoiler} onChange={(e) => onChange({ spoiler: e.target.value })} />
            </label>
          )}
          {platform === "threads" && (
            <label className="block">
              <span className="text-ink-muted">Topic (optional)</span>
              <input className={field} dir="auto" maxLength={50} value={s.topic} onChange={(e) => onChange({ topic: e.target.value })} />
            </label>
          )}
          {article && (
            <>
              <label className="block">
                <span className="text-ink-muted">Title</span>
                <input className={field} dir="auto" maxLength={250} value={s.title ?? articleParts(text.trim(), null).title} onChange={(e) => onChange({ title: e.target.value })} />
              </label>
              {s.title === null ? <p className="text-ink-muted">Taken from the first line of the text.</p> : <button type="button" className={linkButton} onClick={() => onChange({ title: null })}>Use the first line of the text</button>}
              <label className="block">
                <span className="text-ink-muted">Tags, with commas between{platform === "dev" ? " (up to 4)" : ""}</span>
                <input className={field} dir="auto" value={s.tags} onChange={(e) => onChange({ tags: e.target.value })} />
              </label>
              {platform === "dev" && (
                <>
                  <p className="text-ink-muted">The text is Markdown on DEV.</p>
                  <label className="block"><span className="text-ink-muted">Series (optional)</span><input className={field} dir="auto" maxLength={100} value={s.series} onChange={(e) => onChange({ series: e.target.value })} /></label>
                  <label className="block"><span className="text-ink-muted">Address of the original, if it was published elsewhere first (optional)</span><input className={field} dir="ltr" value={s.canonicalUrl} onChange={(e) => onChange({ canonicalUrl: e.target.value })} /></label>
                </>
              )}
              {platform === "wordpress" && pictures.length > 0 && <Check label="Use the first picture as the article's featured image" checked={s.cover} onChange={(cover) => onChange({ cover })} />}
              <Check label="Send it as a draft, and publish it there myself" checked={s.draft} onChange={(draft) => onChange({ draft })} />
            </>
          )}
          {platform === "youtube" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="text-ink-muted">Visibility</span>
                  <select className={field} value={s.privacy} onChange={(e) => onChange({ privacy: e.target.value as VideoPrivacy })}>
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </label>
                <label>
                  <span className="text-ink-muted">Category</span>
                  <select className={field} value={s.categoryId} onChange={(e) => onChange({ categoryId: e.target.value })}>
                    {YOUTUBE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="text-ink-muted">Tags, with commas between</span>
                <input className={field} dir="auto" value={s.tags} onChange={(e) => onChange({ tags: e.target.value })} />
              </label>
              {social.available && <PlaylistPicker accountId={account.id} social={social} value={s.playlistId} onChange={(playlistId) => onChange({ playlistId })} />}
              {pictures.length > 0 && (
                <label className="block">
                  <span className="text-ink-muted">Thumbnail</span>
                  <select className={field} value={s.thumbnailId ?? ""} onChange={(e) => onChange({ thumbnailId: e.target.value || null })}>
                    <option value="">Let YouTube pick one</option>
                    {pictures.map((m, i) => <option key={m.id} value={m.id}>{`Picture ${i + 1}: ${m.name}`}</option>)}
                  </select>
                </label>
              )}
              <div>
                <Check label="Altered or synthetic content (AI)" checked={s.synthetic ?? draft.media.some((m) => m.kind === "video" && m.synthetic)} onChange={(synthetic) => onChange({ synthetic })} />
                <Check label="Made for kids" checked={s.madeForKids} onChange={(madeForKids) => onChange({ madeForKids })} />
                <Check label="Tell subscribers" checked={s.notify} onChange={(notify) => onChange({ notify })} />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** X through its share page: free, and the person presses Post there. */
function ShareOnX({ draft, onDraft }: { draft: PostDraft; onDraft: Props["onDraft"] }) {
  const text = draft.xText ?? draft.text;
  const used = xLength(text.trim());
  const over = used > X_TEXT;
  return (
    <section className={card} aria-label="Share on X">
      <div className="flex items-center gap-2">
        <span aria-hidden className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-raised text-[11px] font-bold">X</span>
        <div>
          <div className="font-semibold">X</div>
          <div className="text-ink-muted">Opens X with the text ready. You press Post there.</div>
        </div>
      </div>
      <div className="mt-2 space-y-2">
        <Check label="Different text here" checked={draft.xText !== null} onChange={(on) => onDraft((d) => ({ ...d, xText: on ? d.text : null }))} />
        {draft.xText !== null && <textarea className={field} rows={3} dir="auto" aria-label="Text for X" value={draft.xText} onChange={(e) => onDraft((d) => ({ ...d, xText: e.target.value }))} />}
        <p className={over ? "text-danger" : "text-ink-muted"}>{used} / {X_TEXT}{over ? ": X asks you to shorten it" : ""}</p>
        {draft.media.length > 0 && <p className="text-ink-muted">Files cannot be sent along: add them on X&apos;s page.</p>}
        {text.trim() ? (
          <a className={ghost} href={xShareUrl(text.trim())} target="_blank" rel="noreferrer">Open X with this text <ExternalLink className="h-3 w-3" /></a>
        ) : (
          <button type="button" className={ghost} disabled>Open X with this text</button>
        )}
      </div>
    </section>
  );
}

export function Composer({ draft, onDraft, accounts, plans, preparing, onCancelPreparing, onFiles, onCaptions, social, onPickProject, onAccounts, onPublish, publishing, onClear }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const setMedia = (fn: (l: DraftMedia[]) => DraftMedia[]) => onDraft((d) => ({ ...d, media: fn(d.media) }));
  const errors = plans.flatMap((p) => p.errors).length;
  const ready = plans.length > 0 && !errors && !preparing.length;
  const later = plans.some((p) => p.at !== null);
  const verb = !later ? "Publish now" : plans.every((p) => p.at !== null) ? "Schedule" : "Publish and schedule";
  const empty = !draft.text && !draft.media.length;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-4">
        <section className={card}>
          <label className="block">
            <span className="mb-1 block font-semibold">Post text</span>
            <textarea className={`${field} text-sm`} rows={6} dir="auto" value={draft.text} onChange={(e) => onDraft((d) => ({ ...d, text: e.target.value }))} placeholder="What do you want to say?" />
          </label>
        </section>

        <section
          className={`${card} ${over ? "border-accent bg-raised" : ""}`}
          aria-label="Files"
          onDragOver={(e) => {
            if (![...e.dataTransfer.types].includes("Files")) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            onFiles([...e.dataTransfer.files]);
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Files</h2>
            <span className="ms-auto" />
            <button type="button" className={ghost} onClick={onPickProject}><FolderOpen className="h-3.5 w-3.5" /> From a project…</button>
            <button type="button" className={ghost} onClick={() => input.current?.click()}><FileUp className="h-3.5 w-3.5" /> From files…</button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              accept=".png,.jpg,.jpeg,.webp,.gif,.avif,.svg,.mp4,.m4v,.mov,.webm,.pdf,.lstudio"
              onChange={(e) => {
                onFiles([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </div>
          {!draft.media.length && !preparing.length && <p className="mt-3 rounded border border-dashed border-edge p-6 text-center text-ink-muted">Add pictures, videos or PDFs, or drop them here. Each video or picture can come from its own project.</p>}
          {draft.media.length > 0 && (
            <ul className="mt-3 space-y-2">
              {draft.media.map((m, i) => (
                <MediaRow
                  key={m.id}
                  item={m}
                  first={i === 0}
                  last={i === draft.media.length - 1}
                  onChange={(patch) => setMedia((l) => l.map((x) => (x.id === m.id ? { ...x, ...patch } : x)))}
                  onCaptions={(file) => onCaptions(m.id, file)}
                  onMove={(by) =>
                    setMedia((l) => {
                      const next = [...l];
                      [next[i], next[i + by]] = [next[i + by], next[i]];
                      return next;
                    })
                  }
                  onRemove={() => setMedia((l) => l.filter((x) => x.id !== m.id))}
                />
              ))}
            </ul>
          )}
          {preparing.length > 0 && (
            <div className="mt-3 space-y-1.5" aria-live="polite">
              {preparing.map((p) => (
                <div key={p.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate" dir="auto">{p.label}</span>
                  <progress className="w-32" max={1} value={p.progress ?? 0} aria-label={p.label} />
                  <span className="w-16 text-end text-ink-muted">{p.progress === null ? "waiting" : `${Math.round(p.progress * 100)}%`}</span>
                </div>
              ))}
              <button type="button" className={linkButton} onClick={onCancelPreparing}>Stop</button>
            </div>
          )}
        </section>

        <section className={card}>
          <h2 className="mb-1 font-semibold">When</h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-1.5"><input type="radio" name="social-when" checked={draft.at === null} onChange={() => onDraft((d) => ({ ...d, at: null }))} /> Now</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="social-when" checked={draft.at !== null} onChange={() => onDraft((d) => ({ ...d, at: suggestedTime() }))} /> At a time</label>
            {draft.at !== null && (
              <>
                <TimeInput label="Time to publish" value={draft.at} onChange={(at) => onDraft((d) => ({ ...d, at }))} />
                <span className="text-ink-muted">{TIME_ZONE}</span>
              </>
            )}
          </div>
        </section>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold">Where it goes</h2>
        {accounts.map((a) => {
          const settings = draft.targets[a.id] ?? { ...defaultTarget(), on: false };
          return (
            <TargetCard
              key={a.id}
              account={a}
              social={social}
              settings={settings}
              draft={draft}
              plan={plans.find((p) => p.account.id === a.id)}
              onChange={(patch) => onDraft((d) => ({ ...d, targets: { ...d.targets, [a.id]: { ...(d.targets[a.id] ?? defaultTarget()), ...patch } } }))}
            />
          );
        })}
        {!accounts.length && (
          <div className={card}>
            <p className="text-ink-body">No account is connected yet.</p>
            <button type="button" className={`${primary} mt-2`} onClick={onAccounts}>Connect accounts</button>
          </div>
        )}
        <ShareOnX draft={draft} onDraft={onDraft} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ghost} disabled={empty} onClick={onClear}>Clear</button>
          <span className="ms-auto" />
          <button type="button" className={primary} disabled={!onPublish || !ready || publishing} onClick={() => setConfirming(true)}>{verb}…</button>
        </div>
        {!onPublish && <p className="text-ink-muted">Publishing runs in the Mac app, where the accounts are connected.</p>}
        {onPublish && errors > 0 && !empty && <p className="text-danger">Fix what is marked above, or turn that platform off.</p>}
      </div>

      {confirming && onPublish && (
        <Modal title={`${verb}?`} wide onClose={() => setConfirming(false)}>
          <ul className="space-y-3">
            {plans.map((p) => (
              <li key={p.account.id} className="flex gap-2">
                <PlatformMark platform={p.account.platform} />
                <div className="min-w-0">
                  <div className="font-semibold" dir="auto">{p.account.name}</div>
                  <div className="text-ink-muted">{p.at === null ? "Now" : showTime(p.at)}</div>
                  {p.units.map((u) => (
                    <div key={u.id}>
                      {describeUnit(u)}
                      {(u.title || u.text) && <>: <span dir="auto" className="text-ink-body">{(u.title || u.text).slice(0, 100)}</span></>}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ghost} onClick={() => setConfirming(false)}>Back</button>
            <button
              type="button"
              className={primary}
              disabled={publishing}
              onClick={async () => {
                await onPublish();
                setConfirming(false);
              }}
            >
              {verb}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
