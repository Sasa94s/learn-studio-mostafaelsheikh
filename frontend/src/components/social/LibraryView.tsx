"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Film, MessageCircle, RefreshCw } from "lucide-react";
import type { LivePost, LivePostPatch, SocialAccount, VideoPrivacy } from "@/types/social";
import { Modal } from "@/components/project/ProjectDialogs";
import { parseTags, platformInfo, platformLabel, textCount } from "@/lib/social/limits";
import { CommentsDialog } from "./CommentsDialog";
import type { Social } from "./useSocial";
import { PlatformMark, card, field, ghost, linkButton, primary, showTime } from "./ui";

const FRESH = 10 * 60_000;

interface Row {
  account: SocialAccount;
  post: LivePost;
}

const number = (n: number) => n.toLocaleString("en", { notation: n >= 10_000 ? "compact" : "standard" });

function EditDialog({ row, social, onClose }: { row: Row; social: Social; onClose: () => void }) {
  const { account, post } = row;
  const can = (f: string) => (post.can.edit as string[]).includes(f);
  const [title, setTitle] = useState(post.title ?? "");
  const [text, setText] = useState(post.text);
  const [tags, setTags] = useState((post.tags ?? []).join(", "));
  const [privacy, setPrivacy] = useState(post.privacy ?? "");
  const patch: LivePostPatch = {};
  if (can("title") && title.trim() !== post.title) patch.title = title.trim();
  if (can("text") && text !== post.text) patch.text = text;
  if (can("tags") && parseTags(tags).join() !== (post.tags ?? []).join()) patch.tags = parseTags(tags);
  if (can("privacy") && privacy !== post.privacy) patch.privacy = privacy as VideoPrivacy;
  const { used, max: usual } = textCount(account, text);
  const count = { used, max: post.maxText ?? usual };
  const busy = social.busy.has("edit");
  return (
    <Modal title={`Edit on ${platformLabel(account.platform)}`} wide onClose={onClose}>
      <div className="space-y-3">
        {can("title") && (
          <label className="block"><span className="text-ink-muted">Title</span><input className={field} dir="auto" maxLength={account.platform === "youtube" ? 100 : 250} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        )}
        {can("text") && (
          <label className="block">
            <span className="text-ink-muted">{account.platform === "youtube" ? "Description" : "Text"} · {count.used} / {count.max}{account.platform === "youtube" ? " bytes" : ""}</span>
            <textarea className={field} rows={8} dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        {can("tags") && <label className="block"><span className="text-ink-muted">Tags</span><input className={field} dir="auto" value={tags} onChange={(e) => setTags(e.target.value)} /></label>}
        {can("privacy") && (
          <label className="block">
            <span className="text-ink-muted">Visibility</span>
            <select className={field} value={privacy} onChange={(e) => setPrivacy(e.target.value)}>
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
          </label>
        )}
        {patch.privacy && post.publishAt && <p>Changing the visibility drops the time it was scheduled for.</p>}
        {social.error && <p className="text-danger" role="alert">{social.error}</p>}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={ghost} onClick={onClose}>Cancel</button>
        <button type="button" className={primary} disabled={busy || !Object.keys(patch).length || count.used > count.max} onClick={async () => (await social.call("edit", "libraryUpdate", account.id, post.id, patch)) && onClose()}>
          {busy ? "Saving…" : `Save on ${platformLabel(account.platform)}`}
        </button>
      </div>
    </Modal>
  );
}

/** Every post the connected accounts have, from any tool, in one list. */
export function LibraryView({ social, onReuse, onAccounts }: { social: Social; onReuse: (text: string) => void; onAccounts: () => void }) {
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [talking, setTalking] = useState<Row | null>(null);
  const accounts = useMemo(() => social.snapshot?.accounts ?? [], [social.snapshot]);
  const shown = accounts.filter((a) => !filter || a.id === filter);
  const { call, library } = social;

  const read = useRef(new Set<string>());
  useEffect(() => {
    if (social.busy.has("start-library")) return;
    for (const a of accounts) {
      if (read.current.has(a.id)) continue;
      read.current.add(a.id);
      if (Date.now() - (library[a.id]?.fetchedAt ?? 0) > FRESH) void call(`read-${a.id}`, "libraryRead", a.id);
    }
  }, [accounts, library, call, social.busy]);

  const q = query.trim().toLowerCase();
  const rows: Row[] = shown
    .flatMap((account) => (library[account.id]?.posts ?? []).map((post) => ({ account, post })))
    .filter(({ post }) => !q || `${post.title ?? ""} ${post.text}`.toLowerCase().includes(q))
    .sort((a, b) => Date.parse(b.post.createdAt) - Date.parse(a.post.createdAt));
  const reading = shown.some((a) => social.busy.has(`read-${a.id}`));
  const more = shown.filter((a) => library[a.id]?.next);

  if (!accounts.length)
    return (
      <div className={`${card} text-center`}>
        <p className="py-4 text-ink-muted">{social.available === false ? "The Mac app shows the posts of your accounts here, where they are connected." : "Connect an account to see its posts here."}</p>
        {social.available && <button type="button" className={primary} onClick={onAccounts}>Connect accounts</button>}
      </div>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Account" className={`${field} !w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{`${platformLabel(a.platform)}: ${a.name}`}</option>)}
        </select>
        <input type="search" aria-label="Search posts" placeholder="Search in what is loaded" dir="auto" className={`${field} !w-56`} value={query} onChange={(e) => setQuery(e.target.value)} />
        <span className="ms-auto" />
        <button type="button" className={ghost} disabled={reading} onClick={() => shown.forEach((a) => void call(`read-${a.id}`, "libraryRead", a.id))}>
          <RefreshCw className={`h-3.5 w-3.5 ${reading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {shown.some((a) => !platformInfo(a.platform).lists) && (
        <p className="text-ink-muted">{[...new Set(shown.filter((a) => !platformInfo(a.platform).lists).map((a) => platformLabel(a.platform)))].join(", ")}: only what was posted from this Mac is listed, because an app cannot read older posts there.</p>
      )}

      {!rows.length && <p className={`${card} py-6 text-center text-ink-muted`}>{reading ? "Reading your posts…" : q ? "No loaded post matches." : "No posts to show."}</p>}
      <ul className="space-y-2">
        {rows.map(({ account, post }) => {
          const s = post.stats;
          return (
            <li key={`${account.id}-${post.id}`} className={`${card} flex gap-3`}>
              <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded bg-ground">
                {post.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={post.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                ) : post.kind === "video" ? <Film className="h-5 w-5 text-ink-muted" /> : <span className="text-ink-muted">Text</span>}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <PlatformMark platform={account.platform} />
                  <span dir="auto" className="font-medium">{account.name}</span>
                  <span className="text-ink-muted">{showTime(post.createdAt)}</span>
                  {post.privacy && post.privacy !== "public" && <span className="rounded bg-raised px-1.5">{post.publishAt ? `Public ${showTime(post.publishAt)}` : post.privacy}</span>}
                </div>
                {post.title && <p className="mt-1 font-semibold" dir="auto">{post.title}</p>}
                {post.text && <p className="mt-1 line-clamp-3 whitespace-pre-line text-ink-body" dir="auto">{post.text}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
                  {s.views !== null && <span>{number(s.views)} views</span>}
                  {s.likes !== null && <span>{number(s.likes)} {account.platform === "facebook" ? "reactions" : "likes"}</span>}
                  {s.comments !== null && <span>{number(s.comments)} comments</span>}
                  {s.shares !== null && <span>{number(s.shares)} shares</span>}
                  <span className="ms-auto flex items-center">
                    <a href={post.url} target="_blank" rel="noreferrer" className={`${linkButton} inline-flex items-center gap-1`}>Open <ExternalLink className="h-3 w-3" /></a>
                    {platformInfo(account.platform).comments && <button type="button" className={`${linkButton} inline-flex items-center gap-1`} onClick={() => setTalking({ account, post })}><MessageCircle className="h-3 w-3" /> Comments</button>}
                    <button type="button" className={linkButton} onClick={() => onReuse([post.title, post.text].filter(Boolean).join("\n\n"))}>Use text again</button>
                    <button type="button" className={linkButton} disabled={!post.can.edit.length} title={post.can.edit.length ? undefined : noEdit(account)} onClick={() => { social.setError(null); setEditing({ account, post }); }}>Edit</button>
                    {post.can.remove && <button type="button" className={`${linkButton} !text-danger`} onClick={() => { social.setError(null); setDeleting({ account, post }); }}>Delete</button>}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {more.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {more.map((a) => (
            <button key={a.id} type="button" className={ghost} disabled={social.busy.has(`read-${a.id}`)} onClick={() => void call(`read-${a.id}`, "libraryRead", a.id, true)}>
              Older on {platformLabel(a.platform)}
            </button>
          ))}
        </div>
      )}

      {editing && <EditDialog row={editing} social={social} onClose={() => setEditing(null)} />}
      {talking && <CommentsDialog account={talking.account} post={talking.post} social={social} onClose={() => setTalking(null)} />}
      {deleting && (
        <Modal title={`Delete from ${platformLabel(deleting.account.platform)}?`} onClose={() => setDeleting(null)}>
          <p className="line-clamp-4 rounded bg-raised p-2 text-ink-body" dir="auto">{deleting.post.title || deleting.post.text || showTime(deleting.post.createdAt)}</p>
          <p className="mt-2">{deletion(deleting.account)}</p>
          {social.error && <p className="mt-2 text-danger" role="alert">{social.error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" autoFocus className={ghost} onClick={() => setDeleting(null)}>Keep it</button>
            <button type="button" className={`${ghost} !text-danger`} disabled={social.busy.has("delete")} onClick={async () => (await call("delete", "libraryRemove", deleting.account.id, deleting.post.id)) && setDeleting(null)}>
              {social.busy.has("delete") ? "Deleting…" : deleting.account.platform === "dev" ? "Unpublish" : deleting.account.platform === "wordpress" ? "Move to trash" : "Delete for good"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function deletion(account: SocialAccount): string {
  if (account.platform === "dev") return "DEV lets no app delete an article. It goes back to your drafts there, and nobody else can read it.";
  if (account.platform === "wordpress") return "It goes to the trash of your site, where you can bring it back for a while.";
  return `It is deleted from ${account.name} with its comments and numbers. This cannot be undone.`;
}

function noEdit(account: SocialAccount): string {
  if (account.platform === "facebook") return "Facebook lets an app edit only the posts it made itself. Open the post to edit it there.";
  if (account.platform === "instagram") return "Instagram lets no app change a caption. Open the post to edit it there.";
  return `${platformLabel(account.platform)} lets no app change a post.`;
}
