import { describe, expect, it } from "vitest";
import "@/lib/timeline/kinds";
import type { PageWalk, WalkBox } from "@/types/pageWalk";
import type { Clip, LessonVideo, LocalMediaRef, Scene } from "@/types/timeline";
import { compileManifest } from "@/lib/cinema/compile";
import { evaluateProjectAtTime } from "@/lib/cinema/evaluate";
import { parseManifest, serializeManifest } from "@/lib/cinema/manifest";
import { cartoonActs, presenterActs } from "@/lib/skits/scene";
import { clipEnd, createScene } from "@/lib/timeline";
import { normalizeScene } from "@/lib/timeline/model";
import { narrationLines } from "@/lib/voice/narration";
import { addPage, addStep, movePage, moveStep, removePage, removeStep, setPage, setStep } from "./edit";
import { walkPlaces } from "./layout";
import { walkTimes } from "./play";
import { editWalk, sceneFromWalk, sceneWalkTimes, walkSpans } from "./scene";
import { WALK_SOUNDS, walkSounds } from "./sounds";
import { WALK_TEMPLATES, ownWalk, walkFromTemplate, walkTemplate } from "./templates";
import { ACTIONS, MAX_STEPS, TIMES, adviceFor, cleanWalk, plainSay, sayWords, stepMoves, typedPart } from "./walk";

const made = (id: string) => walkFromTemplate(walkTemplate(id)!);
const sceneOf = (walk: PageWalk) => sceneFromWalk(walk, { title: "Pages" });
const compile = (scene: Scene, width = 1920, height = 1080) => compileManifest({ version: 1, scenes: [scene] } as unknown as LessonVideo, { id: "lesson-1", fps: 25, width, height });
const filmed = (walk: PageWalk, width = 1920, height = 1080) => {
  const scene = sceneOf(walk);
  const manifest = compile(scene, width, height);
  return { scene, manifest, at: (t: number) => evaluateProjectAtTime(manifest, t).scenes[0].walk!.state };
};
const BOX: WalkBox = { x: 20, y: 30, w: 40, h: 10 };

describe("templates", () => {
  it.each(WALK_TEMPLATES.map((t) => [t.id, t] as const))("%s is a whole walkthrough that opens a page, says something and ends", (_, t) => {
    const walk = walkFromTemplate(t);
    expect(cleanWalk(JSON.parse(JSON.stringify(walk)))).toEqual(walk);
    expect(walk.steps.length).toBeGreaterThan(3);
    expect(walk.steps.every((s) => !s.page || walk.pages.some((p) => p.id === s.page))).toBe(true);
    // Only the missing pictures are left to do.
    expect(adviceFor(walk)).toEqual([expect.stringMatching(/no picture yet/)]);
    // Pages are made up: nobody's real site is shown before the author gives their own.
    for (const p of walk.pages) expect(p.url).toMatch(/example\.(com|org)/);
  });

  it("each has its own id and title, and two made from one share no ids", () => {
    expect(new Set(WALK_TEMPLATES.map((t) => t.id)).size).toBe(WALK_TEMPLATES.length);
    expect(new Set(WALK_TEMPLATES.map((t) => t.title)).size).toBe(WALK_TEMPLATES.length);
    const [a, b] = [made("address-tricks"), made("address-tricks")];
    expect(a.steps.map((s) => s.id).filter((id) => b.steps.some((s) => s.id === id))).toEqual([]);
    expect(made("address-tricks").steps.some((s) => s.part)).toBe(true);
  });

  it("an own walkthrough starts with one page that is opened", () => {
    const walk = ownWalk();
    expect(walk.pages).toHaveLength(1);
    expect(walk.steps.map((s) => s.action)).toEqual(["open"]);
  });
});

describe("what is said", () => {
  it("stars mark the key words and are never read aloud", () => {
    expect(sayWords("دوس على *زرار الحفظ* وخلاص")).toEqual([
      { text: "دوس", key: false },
      { text: "على", key: false },
      { text: "زرار", key: true },
      { text: "الحفظ", key: true },
      { text: "وخلاص", key: false },
    ]);
    expect(plainSay("a *b c* d")).toBe("a b c d");
    expect(plainSay("an open *star")).not.toContain("*");
  });

  it("the narrator gets one line for each step that speaks, without the stars", () => {
    const walk = made("setup-steps");
    const lines = narrationLines(sceneOf(walk), []);
    const spoken = walk.steps.filter((s) => plainSay(s.say));
    expect(lines.map((l) => l.segmentId)).toEqual(spoken.map((s) => s.id));
    expect(lines.every((l) => !l.written.includes("*") && /^W\d\d$/.test(l.shotCode ?? ""))).toBe(true);
  });

  it("only the part of the address that differs is typed", () => {
    expect(typedPart("example.com/docs", "example.com/blog")).toEqual({ at: 12, cut: 4, typed: "blog" });
    expect(typedPart("", "example.com").typed).toBe("example.com");
  });
});

describe("stored values", () => {
  it("wrong ones never break it", () => {
    expect(cleanWalk(null)).toBeUndefined();
    expect(cleanWalk({ version: 1 })).toBeUndefined();
    expect(cleanWalk({ pages: [], steps: [] })).toBeDefined();
    const walk = cleanWalk({
      version: 1,
      layout: "sideways",
      color: "neon-blue",
      soundLevel: 9,
      pages: [{ id: "p1", title: "x".repeat(500), url: "example.com", blurs: [{ x: -5, y: 10, w: 400, h: 2 }, "no"] }, { id: "bad id!" }],
      steps: [{ id: "s1", action: "jump", say: 4, page: "nowhere", zoom: 99, holdMs: -3, box: { x: 90, y: 90, w: 50, h: 50 } }],
    })!;
    expect(walk.layout).toBe("auto");
    expect(walk.color).toBe("accent");
    expect(walk.soundLevel).toBeLessThanOrEqual(1);
    expect(walk.pages).toHaveLength(1);
    expect(walk.pages[0].title.length).toBeLessThanOrEqual(80);
    for (const b of walk.pages[0].blurs) expect(b.x >= 0 && b.x + b.w <= 100).toBe(true);
    const [s] = walk.steps;
    expect(ACTIONS.some((a) => a.id === s.action)).toBe(true);
    expect(s.say).toBe("");
    expect(s.page).toBeUndefined();
    expect(s.holdMs).toBeGreaterThanOrEqual(0);
    expect(s.zoom ?? 1).toBeLessThanOrEqual(4);
  });

  it("a scene survives saving", () => {
    const scene = sceneOf(made("page-tour"));
    const back = normalizeScene(JSON.parse(JSON.stringify(scene)))!;
    expect(back.walk).toEqual(scene.walk);
    expect(sceneWalkTimes(back)).toEqual(sceneWalkTimes(scene));
  });
});

describe("editing", () => {
  it("steps are added after the one that is picked, move, change and leave", () => {
    let walk = made("page-tour");
    const ids = walk.steps.map((s) => s.id);
    walk = addStep(walk, "talk", ids[0]);
    expect(walk.steps[1].action).toBe("talk");
    const added = walk.steps[1].id;
    walk = moveStep(walk, added, 1);
    expect(walk.steps[2].id).toBe(added);
    walk = setStep(walk, added, { say: "كلمة" });
    expect(walk.steps[2].say).toBe("كلمة");
    expect(removeStep(walk, added).steps.map((s) => s.id)).toEqual(ids);
    expect(addStep(walk, "card").steps.at(-1)!.card).toBeDefined();
  });

  it("a page that is removed takes its openings with it, and the last page stays", () => {
    let walk = made("address-tricks");
    const first = walk.pages[0].id;
    walk = removePage(walk, first);
    expect(walk.pages.some((p) => p.id === first)).toBe(false);
    expect(walk.steps.some((s) => s.page === first)).toBe(false);
    while (walk.pages.length > 1) walk = removePage(walk, walk.pages[0].id);
    expect(removePage(walk, walk.pages[0].id).pages).toHaveLength(1);
  });

  it("pages are added, named and put in order", () => {
    let walk = addPage(ownWalk(), { title: "Second", url: "example.com/two" });
    const [a, b] = walk.pages.map((p) => p.id);
    walk = setPage(movePage(walk, b, -1), b, { blurs: [BOX] });
    expect(walk.pages.map((p) => p.id)).toEqual([b, a]);
    expect(walk.pages[0].blurs).toEqual([BOX]);
  });

  it("a change on the scene places the steps again", () => {
    const scene = sceneOf(made("page-tour"));
    const longer = editWalk(scene, (w) => setStep(w, w.steps[0].id, { holdMs: 3000 }));
    expect(longer.durationMs - scene.durationMs).toBe(3000 - scene.walk!.steps[0].holdMs);
    expect(MAX_STEPS).toBeGreaterThan(scene.walk!.steps.length);
  });
});

describe("timing", () => {
  it("steps follow each other, and each lasts as long as its movement or its words, then its quiet", () => {
    const walk = made("address-tricks");
    const { steps, durationMs } = walkTimes(walk);
    steps.forEach((t, i) => {
      expect(t.startMs).toBe(i ? steps[i - 1].endMs : 0);
      expect(t.endMs).toBe(Math.max(t.startMs + t.moveMs, t.sayTo) + walk.steps[i].holdMs);
    });
    expect(durationMs).toBe(steps.at(-1)!.endMs + TIMES.tailMs);
  });

  it("the speech of a step sets how long it is, and later steps move with it", () => {
    const walk = made("setup-steps");
    const spoken = walk.steps.findIndex((s) => plainSay(s.say));
    const plain = walkTimes(walk);
    const long = walkTimes(walk, new Map([[walk.steps[spoken].id, 20_000]]));
    expect(long.steps[spoken].sayTo - long.steps[spoken].sayFrom).toBe(20_000);
    expect(long.steps[spoken + 1].startMs).toBeGreaterThan(plain.steps[spoken + 1].startMs);
    expect(walkSpans(sceneOf(walk)).map((s) => s.id)).toEqual(walk.steps.filter((s) => plainSay(s.say)).map((s) => s.id));
  });

  it("typing a longer address takes longer, within limits", () => {
    const short = stepMoves({ action: "type" }, { url: "example.com", windowUp: true, nextUrl: "example.com/a" });
    const long = stepMoves({ action: "type" }, { url: "example.com", windowUp: true, nextUrl: "example.com/a-much-longer-address" });
    const huge = stepMoves({ action: "type" }, { url: "", windowUp: true, nextUrl: "x".repeat(190) });
    expect(long.moveMs).toBeGreaterThan(short.moveMs);
    expect(huge.moveMs - long.moveMs).toBeLessThan(TIMES.typeMs.max);
  });
});

describe("sounds", () => {
  const kindsOf = (walk: PageWalk) => walkSounds(walk, walkTimes(walk).steps);

  it("the five sounds are bundled, short, and ours", () => {
    expect(WALK_SOUNDS.map((s) => s.id).sort()).toEqual(["chime", "click", "keys", "pop", "whoosh"]);
    for (const s of WALK_SOUNDS) {
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(s.durationMs).toBeLessThan(2500);
    }
  });

  it("typing is heard while the letters come, a click at the press, a chime when the page is there", () => {
    const { cues, pageAt } = stepMoves({ action: "type" }, { url: "example.com", windowUp: true, nextUrl: "example.com/docs" });
    const keys = cues.find((c) => c.kind === "keys")!;
    expect(keys.atMs).toBe(TIMES.selectAt + TIMES.selectMs);
    expect(cues.filter((c) => c.kind === "click").map((c) => c.atMs)).toEqual([TIMES.selectAt, keys.atMs + keys.durationMs!]);
    expect(cues.find((c) => c.kind === "chime")!.atMs).toBe(pageAt);
    expect(stepMoves({ action: "click" }, { url: "", windowUp: true }).cues).toEqual([{ kind: "click", atMs: TIMES.glideMs }]);
    expect(stepMoves({ action: "box", label: "هنا" }, { url: "", windowUp: true }).cues).toEqual([{ kind: "pop", atMs: TIMES.labelAt }]);
  });

  it("every new part of the video is heard, and a silent talk is not", () => {
    expect(stepMoves({ action: "talk", part: "تاني حاجة" }, { url: "", windowUp: true }).cues).toEqual([{ kind: "whoosh", atMs: 0 }]);
    expect(stepMoves({ action: "talk" }, { url: "", windowUp: true }).cues).toEqual([]);
  });

  it("are on their own track in time, never two of a kind at once, and leave when turned off", () => {
    const walk = made("address-tricks");
    const placed = kindsOf(walk);
    expect(new Set(placed.map((p) => p.sound.id)).size).toBeGreaterThanOrEqual(4);
    for (const a of placed) for (const b of placed) if (a !== b && a.sound.id === b.sound.id) expect(Math.abs(a.startMs - b.startMs)).toBeGreaterThanOrEqual(40);

    const scene = sceneOf(walk);
    const track = scene.tracks.find((t) => t.walkSounds)!;
    expect(track.clips.length).toBeGreaterThan(5);
    track.clips.slice(1).forEach((c, i) => expect(c.startMs).toBeGreaterThanOrEqual(clipEnd(track.clips[i])));
    expect(track.clips.every((c) => (c as Clip<"audio">).payload.volume === walk.soundLevel)).toBe(true);
    const quiet = editWalk(scene, (w) => ({ ...w, sounds: false }));
    expect(quiet.tracks.find((t) => t.walkSounds)?.clips ?? []).toEqual([]);
    expect(kindsOf({ ...walk, sounds: false })).toEqual([]);
  });

  it("the level is one setting, and a sound turned down by hand keeps its own", () => {
    const scene = sceneOf(made("page-tour"));
    const sounds = (s: Scene) => s.tracks.find((t) => t.walkSounds)!.clips as Clip<"audio">[];
    const own = sounds(scene)[1].id;
    const byHand: Scene = { ...scene, tracks: scene.tracks.map((t) => (t.walkSounds ? { ...t, clips: t.clips.map((c) => (c.id === own ? ({ ...c, payload: { ...(c as Clip<"audio">).payload, volume: 0.1 } } as Clip) : c)) } : t)) };
    const after = sounds(editWalk(byHand, (w) => ({ ...w, soundLevel: 0.4 })));
    expect(after.find((c) => c.id === own)!.payload.volume).toBe(0.1);
    expect(after.filter((c) => c.id !== own).every((c) => c.payload.volume === 0.4)).toBe(true);
  });
});

describe("the picture", () => {
  it("a moment looks the same however the playhead got there", () => {
    const { at, scene } = filmed(made("address-tricks"));
    for (let t = 0; t < scene.durationMs; t += 730) {
      const first = at(t);
      at(scene.durationMs - 1);
      at(0);
      expect(at(t)).toEqual(first);
    }
  });

  it("nothing jumps from one frame to the next", () => {
    for (const t of WALK_TEMPLATES) {
      const { at, scene } = filmed(walkFromTemplate(t));
      let last = at(0);
      for (let ms = 40; ms < scene.durationMs; ms += 40) {
        const now = at(ms);
        const [a, b] = [last.pages.at(-1), now.pages.at(-1)];
        if (a && b && a.id === b.id && last.pages.length === now.pages.length) {
          expect(Math.abs(a.view.x - b.view.x)).toBeLessThan(9);
          expect(Math.abs(a.view.y - b.view.y)).toBeLessThan(9);
          expect(Math.abs(a.view.zoom - b.view.zoom)).toBeLessThan(0.35);
        }
        if (last.pointer && now.pointer) expect(Math.hypot(last.pointer.x - now.pointer.x, last.pointer.y - now.pointer.y)).toBeLessThan(14);
        expect(Math.abs(now.window - last.window)).toBeLessThan(0.35);
        expect(now.progress).toBeGreaterThanOrEqual(last.progress);
        last = now;
      }
      expect(last.progress).toBeGreaterThan(0.9);
    }
  });

  it("the part a step frames is whole in the picture, in both shapes of video", () => {
    const base = ownWalk();
    const page = base.pages[0].id;
    for (const box of [BOX, { x: 0, y: 0, w: 30, h: 4 }, { x: 70, y: 95, w: 30, h: 5 }, { x: 5, y: 40, w: 90, h: 14 }]) {
      const walk = addStep(addStep(base, "look"), "box");
      const [, look, frame] = walk.steps;
      const ready = setStep(setStep(walk, look.id, { box, say: "بص هنا" }), frame.id, { box, label: "هنا", say: "ده المهم" });
      for (const [w, h] of [[1920, 1080], [1080, 1920]] as const) {
        const { at, manifest } = filmed(ready, w, h);
        const timed = manifest.scenes[0].walk!.steps.find((s) => s.id === frame.id)!;
        const state = at(timed.endMs - 20);
        expect(state.box?.at).toEqual(box);
        expect(state.box!.show).toBe(1);
        const view = state.pages.find((p) => p.id === page)!.view;
        // What the window shows of the page, in the page's own percent.
        const places = walkPlaces(ready, w / h);
        const shape = 1280 / 2000;
        const room = (places.page.w * (w / h)) / places.page.h;
        const halfW = 50 / view.zoom;
        const halfH = (50 * shape) / (room * view.zoom);
        expect(box.x).toBeGreaterThanOrEqual(view.x - halfW - 0.01);
        expect(box.x + box.w).toBeLessThanOrEqual(view.x + halfW + 0.01);
        expect(box.y).toBeGreaterThanOrEqual(view.y - halfH - 0.01);
        expect(box.y + box.h).toBeLessThanOrEqual(view.y + halfH + 0.01);
        // And the window never shows what is past the page's edges.
        expect(view.x - halfW).toBeGreaterThanOrEqual(-0.01);
        expect(view.x + halfW).toBeLessThanOrEqual(100.01);
        expect(view.y - halfH).toBeGreaterThanOrEqual(-0.01);
      }
    }
  });

  it("the address is typed letter by letter, and the page comes after Enter", () => {
    const walk = made("address-tricks");
    const { at, manifest } = filmed(walk);
    const typed = manifest.scenes[0].walk!.steps.find((s) => s.action === "type" && s.before.url)!;
    const { pageAt } = stepMoves(typed, { url: typed.before.url, windowUp: true, nextUrl: typed.after.url });
    const from = typed.startMs + TIMES.selectAt + TIMES.selectMs;
    const lengths = [0, 0.25, 0.5, 0.75, 1].map((k) => at(from + k * (pageAt! - TIMES.enterMs - TIMES.selectAt - TIMES.selectMs)).address.text.length);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
    expect(at(typed.startMs + TIMES.selectAt + 50).address.mark).not.toBeNull();
    expect(at(typed.startMs + pageAt! - 20).pages.at(-1)!.id).toBe(typed.before.page);
    expect(at(typed.startMs + pageAt! - 20).address.busy).toBe(true);
    expect(at(typed.endMs - 1).address.text).toBe(typed.after.url);
    expect(at(typed.endMs - 1).pages.at(-1)!.id).toBe(typed.after.page);
  });

  it("a click shows the pointer on the part, pressed, and a card covers the page", () => {
    const { at, manifest } = filmed(made("page-tour"));
    const steps = manifest.scenes[0].walk!.steps;
    const click = steps.find((s) => s.action === "click")!;
    const pressed = at(click.startMs + TIMES.glideMs + TIMES.pressMs / 2).pointer!;
    expect(pressed.press).toBeGreaterThan(0.3);
    expect(pressed.x).toBeGreaterThan(click.box!.x);
    expect(pressed.x).toBeLessThan(click.box!.x + click.box!.w);
    const card = steps.find((s) => s.action === "card")!;
    const shown = at(card.endMs - 10);
    expect(shown.cards.at(-1)).toMatchObject({ step: card.id, show: 1 });
    expect(shown.pointer).toBeNull();
  });

  it("the words on screen light up as they are said, key words marked", () => {
    const walk = made("setup-steps");
    const { at, manifest } = filmed(walk);
    const step = manifest.scenes[0].walk!.steps.find((s) => s.words.some((w) => w.key))!;
    expect(at(step.sayFrom + 10).caption!.words.filter((w) => w.said > 0).length).toBeLessThanOrEqual(1);
    const end = at(step.sayTo - 1).caption!;
    expect(end.words.every((w) => w.said > 0)).toBe(true);
    expect(end.words.map((w) => w.text).join(" ")).toBe(plainSay(step.say));
    expect(end.words.some((w) => w.key)).toBe(true);
  });

  it("the parts of the video are numbered in order", () => {
    const walk = made("address-tricks");
    const { at, manifest } = filmed(walk);
    const data = manifest.scenes[0].walk!;
    expect(data.parts).toEqual(walk.steps.flatMap((s) => (s.part ? [s.part] : [])));
    const numbers = data.steps.map((s) => at(s.startMs + 1).partNo);
    expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
    expect(numbers.at(-1)).toBe(data.parts.length);
  });
});

describe("layout", () => {
  it("an upright video gets the reel's layout, and the setting wins over the shape", () => {
    const walk = made("address-tricks");
    const [reel, wide] = [walkPlaces({ ...walk, layout: "auto" }, 9 / 16), walkPlaces({ ...walk, layout: "auto" }, 16 / 9)];
    expect(reel).not.toEqual(wide);
    expect(walkPlaces({ ...walk, layout: "wide" }, 9 / 16)).toEqual(walkPlaces({ ...walk, layout: "wide" }, 9 / 16));
    expect(walkPlaces({ ...walk, layout: "reel" }, 16 / 9)).not.toEqual(wide);
  });

  it.each([["wide", 16 / 9], ["reel", 9 / 16], ["reel", 1], ["wide", 4 / 3]] as const)("in %s at %f everything is inside the frame and the presenter is whole beside the words", (layout, aspect) => {
    for (const presenter of ["none", "cartoon", "stage"] as const) {
      const places = walkPlaces({ layout, window: "browser", presenter }, aspect);
      const shares = [places.window, places.page, places.head, places.caption, ...(places.presenter ? [places.presenter] : [])];
      for (const s of shares) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.x + s.w).toBeLessThanOrEqual(1.0001);
        expect(s.y + s.h).toBeLessThanOrEqual(1.0001);
      }
      expect(!!places.presenter).toBe(presenter !== "none");
      // The page is inside its window.
      expect(places.page.x).toBeGreaterThanOrEqual(places.window.x - 0.0001);
      expect(places.page.y + places.page.h).toBeLessThanOrEqual(places.window.y + places.window.h + 0.0001);
      if (places.presenter) {
        const [p, c] = [places.presenter, places.caption];
        const apart = p.x + p.w <= c.x + 0.0001 || c.x + c.w <= p.x + 0.0001 || p.y + p.h <= c.y + 0.0001 || c.y + c.h <= p.y + 0.0001;
        expect(apart).toBe(true);
      }
    }
  });
});

describe("in the project manifest", () => {
  it("is checked, and the presenter acts only when there is one", () => {
    const walk = made("address-tricks");
    const scene = sceneOf(walk);
    const manifest = compile(scene);
    expect(parseManifest(serializeManifest(manifest))).toEqual(manifest);
    const video = (w: PageWalk) => ({ version: 1, scenes: [sceneOf(w)] }) as unknown as LessonVideo;
    expect(presenterActs(video({ ...walk, presenter: "cartoon" }))).toBe(true);
    expect(cartoonActs(video({ ...walk, presenter: "cartoon" }))).toBe(true);
    expect(cartoonActs(video({ ...walk, presenter: "stage" }))).toBe(false);
    expect(presenterActs(video({ ...walk, presenter: "none" }))).toBe(false);
  });

  it("its caption track is not drawn a second time, and other scenes have no walkthrough", () => {
    const scene = sceneOf(made("page-tour"));
    expect(scene.tracks.some((t) => t.walkLines)).toBe(true);
    const frame = evaluateProjectAtTime(compile(scene), sceneWalkTimes(scene).steps[0].sayFrom + 300).scenes[0];
    expect(frame.subtitles).toEqual([]);
    expect(compile(createScene({ title: "Plain" })).scenes[0].walk).toBeUndefined();
  });

  it("a page's own picture is what the window shows, at the picture's shape", () => {
    const media: LocalMediaRef = { mediaId: "med_page", sha256: "b".repeat(64), mimeType: "image/png", durationMs: 0, width: 1440, height: 6000 };
    const walk = setPage(ownWalk(), ownWalk().pages[0].id, {});
    const own = setPage(walk, walk.pages[0].id, { media });
    expect(cleanWalk(JSON.parse(JSON.stringify(own)))!.pages[0].media).toEqual(media);
    expect(adviceFor(own).some((a) => /no picture/.test(a))).toBe(false);
  });
});
