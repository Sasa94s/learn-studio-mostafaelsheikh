"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { Playlist } from "@/types/social";
import type { Social } from "./useSocial";
import { field, ghost } from "./ui";

/** Picks the YouTube playlist a video joins, or makes a new one: a course is a playlist there. */
export function PlaylistPicker({ accountId, social, value, onChange }: { accountId: string; social: Social; value: string; onChange: (id: string) => void }) {
  const { ask } = social;
  const [list, setList] = useState<Playlist[] | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
  useEffect(() => {
    void run(async () => setList(await ask("playlists", accountId)));
  }, [ask, accountId, run]);

  return (
    <div>
      <label className="block">
        <span className="text-ink-muted">Playlist</span>
        <select className={field} disabled={!list} value={value} onChange={(e) => (e.target.value === "new" ? setName("") : onChange(e.target.value))}>
          <option value="">{list || error ? "None" : "Reading your playlists…"}</option>
          {list?.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          {/* Picked before, and not read yet or deleted since. */}
          {value && !list?.some((p) => p.id === value) && <option value={value}>The one picked before</option>}
          <option value="new">New playlist…</option>
        </select>
      </label>
      {name !== null && (
        <div className="mt-1 flex gap-2">
          <input autoFocus className={field} dir="auto" maxLength={150} aria-label="New playlist's name" value={name} onChange={(e) => setName(e.target.value)} />
          <button
            type="button"
            className={ghost}
            disabled={busy || !name.trim()}
            onClick={() =>
              void run(async () => {
                const made = await ask("createPlaylist", accountId, name);
                setList((l) => [...(l ?? []), made]);
                onChange(made.id);
                setName(null);
              })
            }
          >
            Create on YouTube
          </button>
          <button type="button" className={ghost} onClick={() => setName(null)}>Cancel</button>
        </div>
      )}
      {error && <p className="text-danger" role="alert">{error}</p>}
    </div>
  );
}
