// Firestore rules tests. Run with: npm run test:rules (from firebase/), which starts the emulator.
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, getDocs, collection, query, where, updateDoc } from "firebase/firestore";

const OWNER = "owner@example.test";
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8").replaceAll("<OWNER_EMAIL>", OWNER);

let env;
const as = (email, verified = true) => env.authenticatedContext(email, { email, email_verified: verified }).firestore();
const HASH = "a".repeat(64);

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-learn-studio", firestore: { rules, host: "127.0.0.1", port: 8080 } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "studio_roles", "rev@example.test"), { role: "reviewer" });
    await setDoc(doc(db, "studio_roles", "author@example.test"), { role: "author" });
    await setDoc(doc(db, "studio_roles", "bot@example.test"), { role: "ai_pipeline" });
    await setDoc(doc(db, "courses", "c1"), { id: "c1", lessons: [] });
    await setDoc(doc(db, "submissions", "s1"), { id: "s1", learnerEmail: "l1@example.test", status: "submitted", notes: "" });
  });
});

describe("roles", () => {
  it("only the owner assigns roles, and never owner", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "studio_roles", "new@example.test"), { role: "author" }));
    await assertFails(setDoc(doc(as(OWNER), "studio_roles", "new@example.test"), { role: "owner" }));
    await assertFails(setDoc(doc(as("rev@example.test"), "studio_roles", "rev@example.test"), { role: "author" }));
    await assertFails(setDoc(doc(as("l1@example.test"), "studio_roles", "l1@example.test"), { role: "reviewer" }));
  });
  it("users read their own role only", async () => {
    await assertSucceeds(getDoc(doc(as("rev@example.test"), "studio_roles", "rev@example.test")));
    await assertFails(getDoc(doc(as("rev@example.test"), "studio_roles", "author@example.test")));
  });
  it("an unverified owner email is not the owner", async () => {
    await assertFails(setDoc(doc(as(OWNER, false), "studio_roles", "x@example.test"), { role: "author" }));
  });
});

describe("courses and presets", () => {
  it("learners read courses but cannot write them", async () => {
    await assertSucceeds(getDoc(doc(as("l1@example.test"), "courses", "c1")));
    await assertFails(setDoc(doc(as("l1@example.test"), "courses", "c1"), { id: "c1", lessons: [] }));
  });
  it("authors and the AI pipeline write courses", async () => {
    await assertSucceeds(setDoc(doc(as("author@example.test"), "courses", "c1"), { id: "c1", lessons: [] }));
    await assertSucceeds(setDoc(doc(as("bot@example.test"), "courses", "c2"), { id: "c2", lessons: [] }));
  });
  it("learners cannot read presets; reviewers cannot write them", async () => {
    await assertFails(getDocs(collection(as("l1@example.test"), "presets")));
    await assertFails(setDoc(doc(as("rev@example.test"), "presets", "p1"), { id: "p1" }));
    await assertSucceeds(setDoc(doc(as("author@example.test"), "presets", "p1"), { id: "p1" }));
  });
});

describe("avatar library", () => {
  const avatar = (id, over = {}) => ({
    id,
    name: "My presenter",
    kind: "primary-human-3d",
    locked: false,
    portraitReferenceFile: "me.png",
    portrait: { fileName: "me.png", mimeType: "image/png", dataUrl: "data:image/png;base64,iVBORw0KGgo=", width: 1, height: 1 },
    lookDescription: "No glasses.",
    garmentColorHex: "#2F3336",
    noGlassesEnforced: true,
    ...over,
  });
  it("only the owner writes avatars", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "avatars", "a1"), avatar("a1")));
    for (const email of ["rev@example.test", "author@example.test", "bot@example.test", "l1@example.test"]) {
      await assertFails(setDoc(doc(as(email), "avatars", "a2"), avatar("a2")));
    }
  });
  it("staff read avatars, learners do not", async () => {
    await assertSucceeds(getDocs(collection(as("author@example.test"), "avatars")));
    await assertFails(getDocs(collection(as("l1@example.test"), "avatars")));
  });
  it("kit originals cannot be overwritten; glasses and palette are settings", async () => {
    await assertFails(setDoc(doc(as(OWNER), "avatars", "kit-primary-presenter"), avatar("kit-primary-presenter")));
    await assertSucceeds(setDoc(doc(as(OWNER), "avatars", "a3"), avatar("a3", { noGlassesEnforced: false, palette: "neon" })));
    await assertFails(setDoc(doc(as(OWNER), "avatars", "a3b"), avatar("a3b", { imageUrl: "https://evil.example.test/x.webp" })));
    await assertFails(setDoc(doc(as(OWNER), "avatars", "a4"), avatar("a4", { locked: true })));
  });
  it("portraits must be image data URLs", async () => {
    const bad = avatar("a5");
    bad.portrait.dataUrl = "data:text/html;base64,PHNjcmlwdD4=";
    await assertFails(setDoc(doc(as(OWNER), "avatars", "a5"), bad));
  });
});

describe("avatar persona and voice library", () => {
  const persona = (over = {}) => ({
    speaking: { pacingWpm: 140, englishTermsShare: 0.25, signaturePhrases: [], avoidPhrases: [] },
    teaching: { dialogueRole: "curious-asker" },
    delivery: { voiceModelId: "voice_1", pitchShiftSemitones: 3, gestureIntensity: 0.7 },
    examples: [{ source: "Lesson 1", text: "خلّينا نشوف" }],
    ...over,
  });
  const avatar = (id, p) => ({
    id,
    name: "My AI avatar",
    kind: "secondary-cartoon-3d",
    locked: false,
    portraitReferenceFile: "me.png",
    lookDescription: "",
    garmentColorHex: "#2F3336",
    noGlassesEnforced: true,
    persona: p,
  });
  const voice = (id, over = {}) => ({
    id,
    name: "Mostafa",
    versionLabel: "v2",
    engine: "rvc-applio",
    modelFileName: "mostafa_v2.pth",
    modelSha256: "b".repeat(64),
    consent: { ownVoice: true, confirmedAt: "2026-12-21T12:00:00Z" },
    notes: "",
    createdAt: "2026-12-21T12:00:00Z",
    ...over,
  });
  it("avatars keep a bounded persona", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "avatars", "p1"), avatar("p1", persona())));
    await assertFails(setDoc(doc(as(OWNER), "avatars", "p2"), avatar("p2", persona({ delivery: { pitchShiftSemitones: 40, gestureIntensity: 0.5 } }))));
    await assertFails(setDoc(doc(as(OWNER), "avatars", "p3"), avatar("p3", persona({ examples: Array(11).fill({ source: "", text: "x" }) }))));
  });
  it("only the owner reads and writes voice versions", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "voice_models", "voice_1"), voice("voice_1")));
    await assertSucceeds(getDocs(collection(as(OWNER), "voice_models")));
    for (const email of ["rev@example.test", "author@example.test", "bot@example.test", "l1@example.test"]) {
      await assertFails(getDocs(collection(as(email), "voice_models")));
      await assertFails(setDoc(doc(as(email), "voice_models", "voice_2"), voice("voice_2")));
    }
  });
  it("a voice version may carry a short WAV preview clip", async () => {
    const sample = { dataUrl: "data:audio/wav;base64,UklGRg==", durationSec: 4.2, text: "أهلاً بيكم", sha256: "d".repeat(64) };
    await assertSucceeds(setDoc(doc(as(OWNER), "voice_models", "v7"), voice("v7", { previewSample: sample })));
    await assertFails(setDoc(doc(as(OWNER), "voice_models", "v8"), voice("v8", { previewSample: { ...sample, dataUrl: "data:text/html;base64,PHNjcmlwdD4=" } })));
    await assertFails(setDoc(doc(as(OWNER), "voice_models", "v9"), voice("v9", { previewSample: { ...sample, durationSec: 60 } })));
  });
  it("a voice version needs own-voice consent, an RVC .pth and its hash", async () => {
    await assertFails(setDoc(doc(as(OWNER), "voice_models", "v3"), voice("v3", { consent: { ownVoice: false, confirmedAt: "x" } })));
    await assertFails(setDoc(doc(as(OWNER), "voice_models", "v4"), voice("v4", { modelFileName: "someone.wav" })));
    await assertFails(setDoc(doc(as(OWNER), "voice_models", "v5"), voice("v5", { modelSha256: "nope" })));
    await assertFails(setDoc(doc(as(OWNER), "voice_models", "v6"), voice("v6", { engine: "other" })));
  });
});

describe("font library", () => {
  const font = (id, over = {}) => ({
    id,
    family: "My Font",
    source: "url-file",
    script: "latin",
    locked: false,
    url: "https://cdn.example.test/fonts/my-font.woff2",
    format: "woff2",
    updatedAt: "2026-12-21T10:00:00Z",
    ...over,
  });
  it("owner and authors add fonts; reviewers, the pipeline and learners do not", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "fonts", "f1"), font("f1")));
    await assertSucceeds(setDoc(doc(as("author@example.test"), "fonts", "f2"), font("f2")));
    for (const email of ["rev@example.test", "bot@example.test", "l1@example.test"]) {
      await assertFails(setDoc(doc(as(email), "fonts", "f3"), font("f3")));
    }
    await assertFails(getDocs(collection(as("l1@example.test"), "fonts")));
  });
  it("brand and catalog fonts cannot be stored or overwritten", async () => {
    await assertFails(setDoc(doc(as(OWNER), "fonts", "brand-ibm-plex-sans-arabic"), font("brand-ibm-plex-sans-arabic")));
    await assertFails(setDoc(doc(as(OWNER), "fonts", "catalog-cairo"), font("catalog-cairo")));
    await assertFails(setDoc(doc(as(OWNER), "fonts", "f4"), font("f4", { locked: true })));
  });
  it("links must be https font files or allowed font stylesheets", async () => {
    await assertFails(setDoc(doc(as(OWNER), "fonts", "f5"), font("f5", { url: "http://cdn.example.test/a.woff2" })));
    await assertFails(setDoc(doc(as(OWNER), "fonts", "f6"), font("f6", { url: "https://cdn.example.test/a.js" })));
    await assertFails(
      setDoc(doc(as(OWNER), "fonts", "f7"), font("f7", { source: "url-css", url: "https://evil.example.test/css?family=X" }))
    );
    await assertSucceeds(
      setDoc(doc(as(OWNER), "fonts", "f8"), font("f8", { source: "url-css", url: "https://fonts.googleapis.com/css2?family=Cairo" }))
    );
  });
  it("uploads must be font data URLs and family names stay CSS-safe", async () => {
    const up = { source: "upload", url: undefined, dataUrl: "data:font/woff2;base64,d09GMgABAAA=" };
    delete up.url;
    const base = font("f9");
    delete base.url;
    await assertSucceeds(setDoc(doc(as(OWNER), "fonts", "f9"), { ...base, ...up }));
    await assertFails(setDoc(doc(as(OWNER), "fonts", "f10"), { ...base, id: "f10", ...up, dataUrl: "data:text/css;base64,Ym9keXt9" }));
    await assertFails(setDoc(doc(as(OWNER), "fonts", "f11"), font("f11", { family: 'X"; } body { color: red' })));
  });
});

describe("human-supervised sign-offs", () => {
  const signoff = (by) => ({ lessonId: "l1", approvedBy: by, approvedAt: "2026-12-21T10:00:00Z", contentHash: HASH });
  it("owner and reviewer sign off in their own name", async () => {
    await assertSucceeds(setDoc(doc(as("rev@example.test"), "lesson_signoffs", "l1"), signoff("rev@example.test")));
    await assertSucceeds(setDoc(doc(as(OWNER), "lesson_signoffs", "l1"), signoff(OWNER)));
  });
  it("nobody signs off in someone else's name", async () => {
    await assertFails(setDoc(doc(as("rev@example.test"), "lesson_signoffs", "l1"), signoff(OWNER)));
  });
  it("authors and the AI pipeline cannot sign off", async () => {
    await assertFails(setDoc(doc(as("author@example.test"), "lesson_signoffs", "l1"), signoff("author@example.test")));
    await assertFails(setDoc(doc(as("bot@example.test"), "lesson_signoffs", "l1"), signoff("bot@example.test")));
  });
});

describe("submissions", () => {
  const sub = (id, email) => ({ id, learnerEmail: email, status: "submitted", notes: "hi", courseId: "c1", lessonId: "l1" });
  it("learners submit only as themselves", async () => {
    await assertSucceeds(setDoc(doc(as("l2@example.test"), "submissions", "s2"), sub("s2", "l2@example.test")));
    await assertFails(setDoc(doc(as("l2@example.test"), "submissions", "s3"), sub("s3", "l1@example.test")));
  });
  it("learners read only their own submissions", async () => {
    const db = as("l2@example.test");
    await assertFails(getDoc(doc(db, "submissions", "s1")));
    await assertSucceeds(getDocs(query(collection(db, "submissions"), where("learnerEmail", "==", "l2@example.test"))));
    await assertFails(getDocs(collection(db, "submissions")));
  });
  it("reviewers mark submissions reviewed; learners cannot", async () => {
    await assertSucceeds(updateDoc(doc(as("rev@example.test"), "submissions", "s1"), { status: "reviewed" }));
    await assertFails(updateDoc(doc(as("l1@example.test"), "submissions", "s1"), { status: "reviewed" }));
  });
});

describe("documentation pages", () => {
  it("only the signed-in owner reads them, and nobody writes them from a client", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "docs_pages", "README"), { slug: "README", markdown: "# Docs" });
    });
    await assertSucceeds(getDoc(doc(as(OWNER), "docs_pages", "README")));
    await assertSucceeds(getDocs(collection(as(OWNER), "docs_pages")));
    await assertFails(getDoc(doc(as(OWNER, false), "docs_pages", "README")));
    await assertFails(getDoc(doc(as("rev@example.test"), "docs_pages", "README")));
    await assertFails(getDoc(doc(as("author@example.test"), "docs_pages", "README")));
    await assertFails(getDoc(doc(as("l1@example.test"), "docs_pages", "README")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "docs_pages", "README")));
    await assertFails(setDoc(doc(as(OWNER), "docs_pages", "README"), { slug: "README", markdown: "x" }));
  });
});

describe("media bin and library", () => {
  const SHA = "b".repeat(64);
  const media = (over = {}) => ({
    id: SHA,
    kind: "image",
    name: "Step 1.png",
    origin: "upload",
    sha256: SHA,
    mime: "image/png",
    bytes: 2048,
    projectId: "p1",
    inLibrary: false,
    favorite: false,
    folder: "",
    tags: [],
    licence: { kind: "own" },
    aiGenerated: false,
    createdAt: "2026-12-21T10:00:00Z",
    updatedAt: "2026-12-21T10:00:00Z",
    ...over,
  });
  const title = (over = {}) => {
    const t = media({ id: "title-1", kind: "title", origin: "title-template", title: { templateId: "intro-card", heading: "مقدمة", direction: "rtl" }, ...over });
    delete t.sha256;
    delete t.mime;
    delete t.bytes;
    return t;
  };
  it("staff read it; owner, authors and the pipeline add items; reviewers and learners do not", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "media_items", SHA), media()));
    await assertSucceeds(setDoc(doc(as("author@example.test"), "media_items", "title-1"), title()));
    await assertSucceeds(getDocs(collection(as("rev@example.test"), "media_items")));
    await assertFails(getDocs(collection(as("l1@example.test"), "media_items")));
    await assertFails(setDoc(doc(as("rev@example.test"), "media_items", SHA), media()));
    await assertFails(setDoc(doc(as("l1@example.test"), "media_items", SHA), media()));
  });
  it("whatever the pipeline saves, and every AI image, is AI-generated", async () => {
    const bot = as("bot@example.test");
    await assertFails(setDoc(doc(bot, "media_items", SHA), media()));
    await assertSucceeds(setDoc(doc(bot, "media_items", SHA), media({ origin: "ai-image", aiGenerated: true })));
    await assertFails(setDoc(doc(as(OWNER), "media_items", SHA), media({ origin: "ai-image" })));
  });
  it("file items are keyed by their SHA-256 and carry no media bytes", async () => {
    await assertFails(setDoc(doc(as(OWNER), "media_items", "x1"), media({ id: "x1" })));
    await assertFails(setDoc(doc(as(OWNER), "media_items", SHA), media({ sha256: "nope", id: SHA })));
    await assertFails(setDoc(doc(as(OWNER), "media_items", SHA), media({ thumbDataUrl: "data:video/webm;base64,AAAA" })));
    await assertFails(setDoc(doc(as(OWNER), "media_items", SHA), media({ projectId: null, inLibrary: false })));
    await assertSucceeds(setDoc(doc(as(OWNER), "media_items", SHA), media({ projectId: null, inLibrary: true })));
  });
  it("music and sound effects need a reusable licence and a source page", async () => {
    const sound = { kind: "audio", mime: "audio/mpeg", origin: "sound-library" };
    await assertFails(setDoc(doc(as(OWNER), "media_items", SHA), media({ ...sound, licence: { kind: "unknown" } })));
    await assertFails(setDoc(doc(as(OWNER), "media_items", SHA), media({ ...sound, licence: { kind: "pixabay", sourceUrl: "http://pixabay.com/x" } })));
    await assertSucceeds(setDoc(doc(as(OWNER), "media_items", SHA), media({ ...sound, licence: { kind: "pixabay", sourceUrl: "https://pixabay.com/music/x" } })));
  });
  it("only owner and authors delete", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "media_items", SHA), media()));
    const { deleteDoc } = await import("firebase/firestore");
    await assertFails(deleteDoc(doc(as("bot@example.test"), "media_items", SHA)));
    await assertSucceeds(deleteDoc(doc(as("author@example.test"), "media_items", SHA)));
  });
});
