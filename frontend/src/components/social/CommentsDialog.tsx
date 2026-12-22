"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { LivePost, PostComment, SocialAccount } from "@/types/social";
import { Modal } from "@/components/project/ProjectDialogs";
import { platformInfo, platformLabel, textCount } from "@/lib/social/limits";
import type { Social } from "./useSocial";
import { field, ghost, linkButton, primary, showTime } from "./ui";

/** The comments under one post, to read, answer and like where the platform lets an app do that. */
export function CommentsDialog({ account, post, social, onClose }: { account: SocialAccount; post: LivePost; social: Social; onClose: () => void }) {
  const { ask } = social;
  const [list, setList] = useState<PostComment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What is answered: a comment, or the post itself. */
  const [to, setTo] = useState<PostComment | null>(null);
  const [text, setText] = useState("");
  const label = platformLabel(account.platform);
  const answers = platformInfo(account.platform).comments === "answer";
  const count = textCount(account, text);

  const run = useCallback(async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);
  const read = useCallback(async () => setList(await ask("comments", account.id, post.id)), [ask, account.id, post.id]);
  useEffect(() => void run(read), [run, read]);

  const send = () =>
    void run(async () => {
      await ask("reply", account.id, post.id, to?.id ?? null, text);
      setText("");
      setTo(null);
      await read();
    });
  const like = (c: PostComment) =>
    void run(async () => {
      await ask("likeComment", account.id, post.id, c.id);
      setList((l) => l && l.map((x) => (x.id === c.id ? { ...x, liked: true, likes: (x.likes ?? 0) + 1, can: { ...x.can, like: false } } : x)));
    });

  return (
    <Modal title={`Comments on ${label}`} wide onClose={onClose}>
      <p className="line-clamp-2 rounded bg-raised p-2 text-ink-body" dir="auto">{post.title || post.text || showTime(post.createdAt)}</p>
      <ul className="mt-3 max-h-[45vh] space-y-3 overflow-y-auto" aria-label="Comments">
        {list?.map((c) => (
          <li key={c.id} className={c.nested ? "ms-6 border-s border-line ps-3" : ""}>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium" dir="auto">{c.author}</span>
              {c.mine && <span className="rounded bg-raised px-1.5">You</span>}
              {c.createdAt && <span className="text-ink-muted">{showTime(c.createdAt)}</span>}
              {!!c.likes && <span className="text-ink-muted">{c.likes} likes</span>}
            </div>
            <p className="whitespace-pre-line text-ink-body" dir="auto">{c.text}</p>
            <div className="-ms-1.5">
              {c.can.reply && <button type="button" className={linkButton} onClick={() => setTo(c)}>Answer</button>}
              {c.can.like && <button type="button" className={linkButton} disabled={busy} onClick={() => like(c)}>Like</button>}
              {c.liked && <span className="px-1.5 text-ink-muted">Liked</span>}
            </div>
          </li>
        ))}
        {!list && !error && <li className="text-ink-muted">Reading the comments…</li>}
        {list?.length === 0 && <li className="text-ink-muted">No comments yet.</li>}
      </ul>
      {error && <p className="mt-2 text-danger" role="alert">{error}</p>}
      {answers ? (
        <div className="mt-3 border-t border-line pt-3">
          <label className="block">
            <span className="flex items-center gap-2 text-ink-muted">
              <span dir="auto">{to ? `Answer to ${to.author}` : "Comment on the post"}</span>
              {to && <button type="button" className={linkButton} onClick={() => setTo(null)}>Comment on the post instead</button>}
              <span className={`ms-auto ${count.used > count.max ? "text-danger" : ""}`}>{count.used} / {count.max}</span>
            </span>
            <textarea className={field} rows={2} dir="auto" aria-label="Your answer" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <p className="text-ink-muted">It is public on {label} as soon as you send it.</p>
        </div>
      ) : (
        <p className="mt-3 text-ink-muted">{label} lets no app write comments. Answer on its page.</p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className={ghost} disabled={busy} onClick={() => void run(read)}>Refresh</button>
        {answers ? <button type="button" className={primary} disabled={busy || !text.trim() || count.used > count.max} onClick={send}>Send</button> : <a className={primary} href={post.url} target="_blank" rel="noreferrer">Open on {label}</a>}
      </div>
    </Modal>
  );
}
