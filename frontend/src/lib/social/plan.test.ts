import { describe, expect, it } from "vitest";
import type { DraftMedia, PostDraft, SocialAccount, SocialPlatform, TargetSettings } from "@/types/social";
import { firstUrl, hasLink, parseTags, textCount, xLength } from "./limits";
import { defaultTarget, describeUnit, emptyDraft, parseDraft, planPost, planTarget, postRequest, serializeDraft } from "./plan";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const ctx = { now: NOW, imageHost: true };
let n = 0;
const file = (ext: string) => `${(++n).toString(16).padStart(64, "0")}.${ext}`;
const image = (o: Partial<DraftMedia> = {}): DraftMedia => ({ id: `m${++n}`, kind: "image", file: file("jpg"), mime: "image/jpeg", bytes: 1000, width: 1080, height: 1080, name: "Slide", durationMs: null, caption: "", alt: "", title: "", synthetic: false, thumb: null, ...o });
const video = (o: Partial<DraftMedia> = {}): DraftMedia => image({ kind: "video", file: file("mp4"), mime: "video/mp4", durationMs: 30_000, name: "Lesson", title: "Lesson one", ...o });
const account = (platform: SocialPlatform): SocialAccount => ({ id: `a-${platform}`, platform, name: platform, connectedAt: "" });
const draft = (o: Partial<PostDraft> = {}): PostDraft => ({ ...emptyDraft(), text: "مرحبا", ...o });
const plan = (platform: SocialPlatform, d: PostDraft, s: Partial<TargetSettings> = {}, c = ctx) => planTarget(d, account(platform), { ...defaultTarget(), ...s }, c);

describe("counting", () => {
  it("counts X's way: links 23, Arabic 1, emoji 2", () => {
    expect(xLength("hello")).toBe(5);
    expect(xLength("مرحبا")).toBe(5);
    expect(xLength("see https://example.com/a/very/long/address/indeed ok")).toBe(4 + 23 + 3);
    expect(xLength("👍🏽")).toBe(2);
    expect(xLength("日本")).toBe(4);
  });
  it("counts a YouTube description in bytes", () => {
    expect(textCount("youtube", "مر").used).toBe(4);
  });
  it("finds links, also bare domains, but not versions or mail addresses", () => {
    expect(hasLink("go to mostafaelsheikh.com now")).toBe(true);
    expect(hasLink("version 2.0.1 of Node.js")).toBe(false);
    expect(hasLink("write to me@example.com")).toBe(false);
    expect(firstUrl("شوف https://example.com/x، تمام")).toBe("https://example.com/x");
  });
  it("splits tags on commas of both languages", () => {
    expect(parseTags("#kafka, Kafka، تعليم\napi")).toEqual(["kafka", "تعليم", "api"]);
  });
});

describe("Facebook", () => {
  it("keeps picture captions, and gives every video its own post", () => {
    const p = plan("facebook", draft({ media: [image({ caption: "One" }), video({ caption: "About it" }), image(), video()] }));
    expect(p.units.map((u) => u.kind)).toEqual(["photos", "video", "video"]);
    expect(p.units[0].media.map((m) => m.caption)).toEqual(["One", undefined]);
    expect(p.units.map((u) => u.text)).toEqual(["مرحبا", "About it", "مرحبا"]);
    expect(p.notes[0]).toMatch(/3 posts/);
    expect(p.errors).toEqual([]);
  });
  it("shows a link's preview only when there is no file", () => {
    expect(plan("facebook", draft({ text: "https://a.dev/x" })).units[0]).toMatchObject({ kind: "text", link: "https://a.dev/x" });
    expect(plan("facebook", draft({ text: "https://a.dev/x", media: [image()] })).units[0].link).toBeUndefined();
    expect(plan("facebook", draft({ text: " " })).errors).toHaveLength(1);
  });
});

describe("Instagram", () => {
  it("makes a Reel, a picture post or carousels of ten", () => {
    expect(plan("instagram", draft({ media: [video()] }), { shareToFeed: false }).units[0]).toMatchObject({ kind: "video", shareToFeed: false });
    expect(plan("instagram", draft({ media: [image(), video()] })).units[0].kind).toBe("carousel");
    const many = plan("instagram", draft({ media: Array.from({ length: 12 }, () => image()) }));
    expect(many.units.map((u) => u.media.length)).toEqual([10, 2]);
  });
  it("sends the JPEG made for it, and says when no cloud can lend pictures", () => {
    const jpeg = { file: file("jpg"), mime: "image/jpeg", bytes: 1, width: 1, height: 1 };
    const d = draft({ media: [image({ mime: "image/gif", instagram: jpeg, caption: "Step 1" })] });
    const p = plan("instagram", d, { captionsInText: true }, { ...ctx, imageHost: false });
    expect(p.units[0].media[0].file).toBe(jpeg.file);
    expect(p.units[0].text).toBe("مرحبا\n\nStep 1");
    expect(p.errors[0]).toMatch(/linked cloud/);
    expect(plan("instagram", draft({ media: [video()] }), {}, { ...ctx, imageHost: false }).errors).toEqual([]);
  });
  it("needs a file and a length it takes", () => {
    expect(plan("instagram", draft()).errors).toHaveLength(1);
    expect(plan("instagram", draft({ media: [video({ durationMs: 90_000 }), image()] })).errors[0]).toMatch(/60 s/);
  });
});

describe("X", () => {
  it("makes a thread of four pictures or one video each, and prices it", () => {
    const p = plan("x", draft({ text: "read https://a.dev", media: [image(), image(), image(), image(), image(), video(), image()] }));
    expect(p.units.map((u) => [u.kind, u.media.length, !!u.reply])).toEqual([["photos", 4, false], ["photos", 1, true], ["video", 1, true], ["photos", 1, true]]);
    expect(p.cost).toBeCloseTo(0.2 + 3 * 0.015 + 7 * 0.005);
  });
  it("holds the text to 280, unless Premium or its own text", () => {
    const long = draft({ text: "م".repeat(300) });
    expect(plan("x", long).errors[0]).toMatch(/20 over/);
    expect(plan("x", long, { premium: true }).errors).toEqual([]);
    expect(plan("x", long, { text: "قصير" }).errors).toEqual([]);
  });
});

describe("YouTube", () => {
  it("uploads each video with its title, and a picture can be the thumbnail", () => {
    const pic = image();
    const p = plan("youtube", draft({ media: [pic, image(), video({ synthetic: true }), video({ title: "Two" })] }), { thumbnailId: pic.id, tags: "a, b" });
    expect(p.units.map((u) => u.title)).toEqual(["Lesson one", "Two"]);
    expect(p.units[0].thumbnail?.file).toBe(pic.file);
    expect(p.units.map((u) => u.youtube!.synthetic)).toEqual([true, false]);
    expect(p.notes.join()).toMatch(/1 picture will not/);
  });
  it("refuses what YouTube refuses", () => {
    expect(plan("youtube", draft({ media: [image()] })).errors).toHaveLength(1);
    expect(plan("youtube", draft({ media: [video({ title: "" })] })).errors[0]).toMatch(/title/);
    expect(plan("youtube", draft({ text: "a < b", media: [video()] })).errors[0]).toMatch(/< or >/);
  });
});

describe("the whole post", () => {
  it("lets each account leave files out and pick its own time", () => {
    const [a, b] = [image(), video()];
    const d = draft({ media: [a, b], at: NOW + 3_600_000 });
    d.targets = { "a-facebook": { ...defaultTarget(), without: [b.id] }, "a-x": { ...defaultTarget(), at: NOW + 7_200_000 }, "a-youtube": { ...defaultTarget(), on: false } };
    const plans = planPost(d, [account("facebook"), account("x"), account("youtube"), account("instagram")], ctx);
    expect(plans.map((p) => p.account.platform)).toEqual(["facebook", "x"]);
    expect(plans[0].units).toHaveLength(1);
    expect(describeUnit(plans[0].units[0])).toBe("1 picture");
    expect(postRequest(d, plans).targets.map((t) => t.at)).toEqual([NOW + 3_600_000, NOW + 7_200_000]);
    expect(plans[1].notes.join()).toMatch(/Mac must be on/);
    expect(plan("facebook", draft({ at: NOW - 1 })).errors[0]).toMatch(/passed/);
  });
  it("keeps a draft and drops one it cannot read", () => {
    const d = draft({ media: [image()], targets: { a: defaultTarget() } });
    expect(parseDraft(serializeDraft(d))).toEqual(d);
    expect(parseDraft("{}")).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 1, draft: { ...d, media: [{ ...d.media[0], file: "../x" }] } }))!.media).toEqual([]);
  });
});
