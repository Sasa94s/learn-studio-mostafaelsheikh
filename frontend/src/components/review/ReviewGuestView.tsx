"use client";

import React from "react";
import { LogOut, MessageSquare } from "lucide-react";
import type { StudioUser } from "@/types/auth";
import type { Lesson } from "@/types/course";
import type { ReviewLink } from "@/types/review";
import type { ReviewStore } from "@/lib/review/store";
import { isLinkActive } from "@/lib/review/comments";
import { ReviewPanel } from "./ReviewPanel";

interface Props {
  user: StudioUser;
  link: ReviewLink;
  lesson: Lesson | null;
  store: ReviewStore;
  onSignOut: () => void;
}

/**
 * What someone without a studio review role sees after opening a review link: the lesson's
 * script and timeline with its comments, and a box to add their own. Nothing else of the studio.
 */
export function ReviewGuestView({ user, link, lesson, store, onSignOut }: Props) {
  const live = isLinkActive(link);
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <MessageSquare className="h-4 w-4 text-accent" /> Lesson review
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-muted">
          <span>{user.email}</span>
          <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1 hover:text-ink">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-4 px-4 py-6 md:grid-cols-[1fr_380px]">
        {!live || !lesson ? (
          <p className="text-sm text-ink-muted md:col-span-2">
            {!live ? "This review link has expired or was revoked. Ask for a new one." : "The lesson for this review link was not found."}
          </p>
        ) : (
          <>
            <section className="space-y-3">
              <h1 dir="auto" className="text-lg font-bold">
                {lesson.titleAr}
              </h1>
              <p dir="auto" className="text-sm text-ink-body">
                {lesson.summary}
              </p>
              {lesson.concepts
                .filter((c) => c.videoMeta)
                .map((c) => (
                  <div key={c.id} className="rounded-lg border border-line bg-surface p-3">
                    <h2 dir="auto" className="text-sm font-semibold">
                      {c.title}
                    </h2>
                    <ol className="mt-2 space-y-1 text-xs text-ink-body">
                      {c.videoMeta!.scriptSegments.map((s) => (
                        <li key={s.id} dir="auto">
                          <span className="font-mono text-ink-muted">
                            {s.startSec}s–{s.endSec}s
                          </span>{" "}
                          {s.spokenText}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
            </section>
            <aside className="rounded-lg border border-line bg-surface p-3">
              <ReviewPanel user={user} lesson={lesson} store={store} link={link} />
            </aside>
          </>
        )}
      </main>
    </div>
  );
}
