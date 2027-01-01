/** Changes to a page walkthrough's pages and steps, for its panel. Each returns a new walkthrough. */
import type { PageWalk, WalkAction, WalkPage, WalkStep } from "@/types/pageWalk";
import type { LocalMediaRef } from "@/types/timeline";
import { newId } from "@/lib/timeline/model";
import { HOLD, MAX_PAGES, MAX_STEPS, cleanCard, takesBox, takesPage } from "./walk";

const swap = <T extends { id: string }>(list: T[], id: string, by: -1 | 1): T[] => {
  const i = list.findIndex((x) => x.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

/** A step with only what its action uses. */
function fitted(step: WalkStep, walk: PageWalk): WalkStep {
  const { page, box, zoom, label, card, ...rest } = step;
  return {
    ...rest,
    ...(takesPage(step.action) && page && walk.pages.some((p) => p.id === page) ? { page } : {}),
    ...(takesBox(step.action) && box ? { box, ...(zoom ? { zoom } : {}) } : {}),
    ...(step.action === "box" && label ? { label } : {}),
    ...(step.action === "card" ? { card: card ?? cleanCard({ kind: "list", title: "", items: [] }) } : {}),
  };
}

export const setStep = (walk: PageWalk, id: string, patch: Partial<WalkStep>): PageWalk => ({ ...walk, steps: walk.steps.map((s) => (s.id === id ? fitted({ ...s, ...patch }, walk) : s)) });
export const moveStep = (walk: PageWalk, id: string, by: -1 | 1): PageWalk => ({ ...walk, steps: swap(walk.steps, id, by) });
export const removeStep = (walk: PageWalk, id: string): PageWalk => ({ ...walk, steps: walk.steps.filter((s) => s.id !== id) });

/** A new step after `after`, or at the end. */
export function addStep(walk: PageWalk, action: WalkAction, after?: string): PageWalk {
  if (walk.steps.length >= MAX_STEPS) return walk;
  const at = after ? walk.steps.findIndex((s) => s.id === after) + 1 : walk.steps.length;
  const step = fitted({ id: newId("step"), action, say: "", holdMs: HOLD.usual, ...(takesPage(action) && action !== "click" && walk.pages[0] ? { page: walk.pages[0].id } : {}) }, walk);
  return { ...walk, steps: [...walk.steps.slice(0, at), step, ...walk.steps.slice(at)] };
}

/** A new page, with its picture when there is one. */
export function addPage(walk: PageWalk, page: { title: string; url: string; media?: LocalMediaRef }): PageWalk {
  if (walk.pages.length >= MAX_PAGES) return walk;
  return { ...walk, pages: [...walk.pages, { id: newId("page"), title: page.title, url: page.url, blurs: [], ...(page.media ? { media: page.media } : {}) }] };
}
export const setPage = (walk: PageWalk, id: string, patch: Partial<WalkPage>): PageWalk => ({ ...walk, pages: walk.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
export const movePage = (walk: PageWalk, id: string, by: -1 | 1): PageWalk => ({ ...walk, pages: swap(walk.pages, id, by) });
/** Takes a page away. The steps that opened it open nothing until another page is picked. */
export const removePage = (walk: PageWalk, id: string): PageWalk => {
  // The last page stays: a walkthrough always has something to show.
  if (walk.pages.length <= 1) return walk;
  const pages = walk.pages.filter((p) => p.id !== id);
  return { ...walk, pages, steps: walk.steps.map((s) => (s.page === id ? fitted({ ...s, page: undefined }, { ...walk, pages }) : s)) };
};
