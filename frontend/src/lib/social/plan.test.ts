import { describe, expect, it } from "vitest";
import type { DraftMedia, PostDraft, SocialAccount, SocialPlatform, TargetSettings } from "@/types/social";
import { PLATFORMS, firstUrl, parseTags, textCount, textLanguage, xLength, xShareUrl } from "./limits";
import { articleParts, defaultTarget, describeUnit, emptyDraft, parseDraft, planPost, planTarget, postRequest, serializeDraft } from "./plan";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const ctx = { now: NOW, imageHost: true };
let n = 0;
const file = (ext: string) => `${(++n).toString(16).padStart(64, "0")}.${ext}`;
const image = (o: Partial<DraftMedia> = {}): DraftMedia => ({ id: `m${++n}`, kind: "image", file: file("jpg"), mime: "image/jpeg", bytes: 1000, width: 1080, height: 1080, name: "Slide", durationMs: null, caption: "", alt: "", title: "", synthetic: false, thumb: null, ...o });
const video = (o: Partial<DraftMedia> = {}): DraftMedia => image({ kind: "video", file: file("mp4"), mime: "video/mp4", durationMs: 30_000, name: "Lesson", title: "Lesson one", ...o });
const pdf = (o: Partial<DraftMedia> = {}): DraftMedia => image({ kind: "document", file: file("pdf"), mime: "application/pdf", width: 0, height: 0, name: "Notes.pdf", ...o });
const shape = (p: ReturnType<typeof plan>) => p.units.map((u) => [u.kind, u.media.length, !!u.reply]);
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
    expect(textCount(account("youtube"), "مر").used).toBe(4);
  });
  it("finds links, also bare domains, but not versions or mail addresses", () => {
    expect(xLength("go to mostafaelsheikh.com now")).toBe(6 + 23 + 4);
    expect(xLength("version 2.0.1 of Node.js")).toBe(24);
    expect(xLength("write to me@example.com")).toBe(23);
    expect(firstUrl("شوف https://example.com/x، تمام")).toBe("https://example.com/x");
  });
  it("counts a Mastodon link as the server says, and Bluesky's letters as people see them", () => {
    expect(textCount({ platform: "mastodon", limits: { text: 1000, media: 4, link: 10, imageBytes: null, videoBytes: null } }, "a https://example.com/long")).toEqual({ used: 12, max: 1000 });
    expect(textCount(account("bluesky"), "👨‍👩‍👧 hi")).toEqual({ used: 4, max: 300 });
  });
  it("tells Arabic with English terms from English", () => {
    expect(textLanguage("شرح الـ idempotency key")).toBe("ar");
    expect(textLanguage("What is a saga?")).toBe("en");
    expect(textLanguage("123 https://a.dev")).toBeUndefined();
  });
  it("puts the text in X's own share page", () => {
    const url = new URL(xShareUrl("سطر & سطر\n#kafka"));
    expect(url.origin + url.pathname).toBe("https://x.com/intent/tweet");
    expect(url.searchParams.get("text")).toBe("سطر & سطر\n#kafka");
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

describe("Telegram", () => {
  it("makes albums of ten, with GIFs and documents apart", () => {
    const p = plan("telegram", draft({ media: [...Array.from({ length: 11 }, () => image()), video(), image({ mime: "image/gif" }), pdf(), pdf()] }), { silent: true });
    expect(shape(p)).toEqual([["photos", 10, false], ["carousel", 2, false], ["photos", 1, false], ["document", 2, false]]);
    expect(p.units.every((u) => u.silent)).toBe(true);
    expect(p.units[3].media[0].name).toBe("Notes.pdf");
  });
  it("sends a text that does not fit under the files first", () => {
    const long = plan("telegram", draft({ text: "م".repeat(1500), media: [image({ caption: "One" })] }));
    expect(long.units.map((u) => [u.kind, u.text.length])).toEqual([["text", 1500], ["photos", 3]]);
    expect(long.errors).toEqual([]);
    const captioned = plan("telegram", draft({ media: [image({ caption: "One" }), image()] }));
    expect(captioned.units.map((u) => u.text)).toEqual(["مرحبا", ""]);
    expect(plan("telegram", draft({ media: [image({ caption: "One" })] })).units.map((u) => u.text)).toEqual(["مرحبا\n\nOne"]);
  });
  it("refuses a file over a bot's 50 MB", () => {
    expect(plan("telegram", draft({ media: [video({ bytes: 60 * 1024 ** 2 })] })).errors[0]).toMatch(/50 MB/);
  });
});

describe("Discord", () => {
  it("warns about files that need a boosted server, and can add captions to the text", () => {
    const p = plan("discord", draft({ media: [image({ caption: "One" }), video({ bytes: 20 * 1024 ** 2 })] }), { captionsInText: true });
    expect(shape(p)).toEqual([["carousel", 2, false]]);
    expect(p.units[0].text).toBe("مرحبا\n\nOne");
    expect(p.errors).toEqual([]);
    expect(p.notes[0]).toMatch(/boosts/);
  });
});

describe("Mastodon", () => {
  it("follows the server's own limits, and threads the rest", () => {
    const d = draft({ media: [image(), image(), image(), video({ bytes: 5000 })], at: NOW + 3_600_000 });
    const a = { ...account("mastodon"), limits: { text: 3, media: 2, link: 23, imageBytes: null, videoBytes: 4000 } };
    const p = planTarget(d, a, { ...defaultTarget(), privacy: "unlisted", spoiler: "Quiz" }, ctx);
    expect(shape(p)).toEqual([["photos", 2, false], ["photos", 1, true], ["video", 1, true]]);
    expect(p.units[0]).toMatchObject({ visibility: "unlisted", spoiler: "Quiz", lang: "ar" });
    expect(p.errors).toHaveLength(2);
    expect(p.notes.join()).toMatch(/schedule a thread.*Mac must be on/);
    expect(plan("mastodon", draft({ at: NOW + 3_600_000 })).notes).toEqual([]);
  });
});

describe("Bluesky", () => {
  it("sends the lighter picture and takes only MP4", () => {
    const small = { file: file("jpg"), mime: "image/jpeg", bytes: 1, width: 1, height: 1 };
    const p = plan("bluesky", draft({ media: [image({ small }), video({ mime: "video/quicktime" })] }));
    expect(p.units[0].media[0].file).toBe(small.file);
    expect(p.errors[0]).toMatch(/not an MP4/);
    expect(plan("bluesky", draft({ text: "م".repeat(301) })).errors[0]).toMatch(/1 over Bluesky's 300/);
  });
});

describe("LinkedIn", () => {
  it("gives every video and document its own post, each with the text", () => {
    const p = plan("linkedin", draft({ media: [image(), image(), video(), pdf(), pdf({ name: "Two.pdf" })] }), { privacy: "private" });
    expect(shape(p)).toEqual([["photos", 2, false], ["video", 1, false], ["document", 1, false], ["document", 1, false]]);
    expect(p.units.map((u) => u.title)).toEqual([undefined, "Lesson one", "Notes.pdf", "Two.pdf"]);
    expect(p.units.every((u) => u.text === "مرحبا" && u.visibility === "private")).toBe(true);
  });
});

describe("Threads", () => {
  it("needs a cloud for any file, and checks the topic and a video's length", () => {
    const p = plan("threads", draft({ media: [video({ durationMs: 301_000 })] }), { topic: "a.b" }, { ...ctx, imageHost: false });
    expect(p.errors).toHaveLength(3);
    expect(plan("threads", draft(), { topic: "Kafka بالعربي" }, { ...ctx, imageHost: false })).toMatchObject({ errors: [], units: [{ kind: "text", topic: "Kafka بالعربي" }] });
    expect(shape(plan("threads", draft({ media: [image(), video(), pdf()] })))).toEqual([["carousel", 2, false]]);
  });
});

describe("articles", () => {
  it("takes the title from the first line unless one was written", () => {
    expect(articleParts("# Saga\n\nBody", null)).toEqual({ title: "Saga", body: "Body" });
    expect(articleParts("One line", null)).toEqual({ title: "One line", body: "One line" });
    expect(articleParts("Body", "Mine")).toEqual({ title: "Mine", body: "Body" });
  });
  it("sends WordPress the files, and DEV the text alone", () => {
    const d = draft({ text: "Title\nBody", media: [image(), pdf()] });
    expect(plan("wordpress", d, { draft: true, tags: "a, b" }).units[0]).toMatchObject({ kind: "article", title: "Title", text: "Body", media: [{}, {}], article: { draft: true, cover: true, tags: ["a", "b"] } });
    const dev = plan("dev", d, { tags: "kafka, java, saga, api, five six", canonicalUrl: "example.com" });
    expect(dev.units[0].media).toEqual([]);
    expect(dev.notes[0]).toMatch(/2 files will not go/);
    expect(dev.errors).toHaveLength(3);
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
  it("plans every platform without an error for one picture and a text", () => {
    for (const { id } of PLATFORMS) if (id !== "youtube") expect([id, plan(id, draft({ media: [image()] })).errors]).toEqual([id, []]);
  });
  it("sends a video's subtitles along", () => {
    const captions = { file: file("vtt"), mime: "text/vtt", lang: "ar", name: "Lesson" };
    expect(plan("youtube", draft({ media: [video({ captions })] }), { playlistId: "PL1" }).units[0]).toMatchObject({ youtube: { playlistId: "PL1" }, media: [{ captions: { file: captions.file, mime: "text/vtt", lang: "ar" } }] });
  });
  it("lets each account leave files out and pick its own time", () => {
    const [a, b] = [image(), video()];
    const d = draft({ media: [a, b], at: NOW + 3_600_000 });
    d.targets = { "a-facebook": { ...defaultTarget(), without: [b.id] }, "a-telegram": { ...defaultTarget(), at: NOW + 7_200_000 }, "a-youtube": { ...defaultTarget(), on: false } };
    const plans = planPost(d, [account("facebook"), account("telegram"), account("youtube"), account("instagram")], ctx);
    expect(plans.map((p) => p.account.platform)).toEqual(["facebook", "telegram"]);
    expect(plans[0].units).toHaveLength(1);
    expect(describeUnit(plans[0].units[0])).toBe("1 picture");
    expect(postRequest(d, plans).targets.map((t) => t.at)).toEqual([NOW + 3_600_000, NOW + 7_200_000]);
    expect(plans[1].notes.join()).toMatch(/Mac must be on/);
    expect(plan("facebook", draft({ at: NOW - 1 })).errors[0]).toMatch(/passed/);
  });
  it("keeps a draft and drops one it cannot read", () => {
    const d = draft({ media: [image()], targets: { a: defaultTarget() } });
    expect(parseDraft(serializeDraft(d))).toEqual(d);
    expect(parseDraft(serializeDraft({ ...d, xText: "x", media: [pdf()] }))).toMatchObject({ xText: "x", media: [{ kind: "document" }] });
    expect(parseDraft("{}")).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 1, draft: { ...d, media: [{ ...d.media[0], file: "../x" }] } }))!.media).toEqual([]);
  });
});
