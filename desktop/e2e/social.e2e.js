"use strict";

/**
 * Publishing, end to end: the real Mac app (Electron, unpackaged) with its real page, queue and
 * files, driven the way a person uses it. Only the platforms, the browser and the keychain are
 * stand-ins (e2e/standins.js), so nothing is ever posted. It runs on this computer only, never in
 * GitHub Actions: `npm run test:e2e` (docs/Testing.md).
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { _electron } = require("playwright-core");
const { TOKENS, BLUESKY_SESSION } = require("./platforms");

const ROOT = path.join(__dirname, "..");
const fixture = (name) => path.join(__dirname, "fixtures", name);
/** Where pictures of each step go, for whoever wants to look: LEARN_STUDIO_E2E_SHOTS=<folder>. */
const SHOTS = process.env.LEARN_STUDIO_E2E_SHOTS;
const LABELS = { facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", linkedin: "LinkedIn", threads: "Threads", telegram: "Telegram", discord: "Discord", mastodon: "Mastodon", bluesky: "Bluesky", wordpress: "WordPress", dev: "DEV" };
const TEXT = "إزاي نمنع الخصم مرتين؟\nشرح سريع للـ idempotency key #kafka";

let data;
let app;
let page;
const problems = [];

async function launch() {
  const env = { ...process.env, LEARN_STUDIO_E2E: path.join(__dirname, "standins.js"), LEARN_STUDIO_E2E_DATA: data, LEARN_STUDIO_MODE: "bundled" };
  // Set by some editors and terminals; it would start plain Node in place of the app.
  delete env.ELECTRON_RUN_AS_NODE;
  // A container has no user namespaces for Chromium's sandbox.
  const args = process.platform === "linux" ? ["--no-sandbox", ROOT] : [ROOT];
  if (SHOTS) args.unshift("--force-device-scale-factor=2");
  app = await _electron.launch({ args, env });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(e.message));
  await page.getByRole("button", { name: "Publish", exact: true }).click({ timeout: 60_000 });
}

const world = () => app.evaluate(() => globalThis.e2e.state());
const tab = (name) => page.getByRole("tab", { name }).click();
async function shot(name) {
  if (!SHOTS) return;
  // The page's bar sticks to the top of what is scrolled to.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: name !== "comments" });
}
const target = (platform) => page.getByRole("region", { name: new RegExp(`^${LABELS[platform]}: `) });
/** The queue's rows, one for each account of a post. */
const row = (post, name) => page.getByRole("main").locator("section").filter({ hasText: post }).getByRole("listitem").filter({ has: page.getByTitle(name, { exact: true }) });

async function until(what, check, ms = 30_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`Waited too long until ${what}.`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function onlyFor(platforms) {
  for (const p of Object.keys(LABELS)) await target(p).getByRole("checkbox", { name: /^Post to / }).setChecked(platforms.includes(p));
}

async function publish(verb) {
  await page.getByRole("button", { name: `${verb}…` }).click();
  await page.getByRole("dialog").getByRole("button", { name: verb, exact: true }).click();
  await page.getByRole("tab", { name: /^Queue/, selected: true }).waitFor();
}

const jobs = () => page.evaluate(() => window.learnStudioDesktop.social.call("snapshot").then((s) => s.jobs.map(({ platform, state, error, results, title }) => ({ platform, state, error, results, title }))));

before(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), "learn-studio-e2e-"));
  // A cloud linked earlier in Cloud storage, which lends files to Instagram and Threads.
  const cloud = [{ id: "cloud-tests", provider: "s3", label: "My lessons", endpoint: "https://s3.example", region: "eu-central-1", bucket: "lessons", prefix: "", pathStyle: false, accessKeyId: "AKIDTESTS", secretAccessKey: "not-a-real-key-000000", createdAt: "2026-01-01T00:00:00Z", connectedAt: "2026-01-01T00:00:00Z" }];
  const { safeStorage } = require("./standins")({ setPath() {} });
  fs.writeFileSync(path.join(data, "cloud-secrets.json"), JSON.stringify({ me_learn_studio_cloud_connections_v1: safeStorage.encryptString(JSON.stringify(cloud)).toString("base64") }));
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  await launch();
});

after(async () => {
  await app?.close();
  fs.rmSync(data, { recursive: true, force: true });
});

test("connects every platform from the Accounts page", async (t) => {
  await tab("Accounts");
  const card = (name) => page.getByRole("region", { name, exact: true });
  const connected = (name, account) => card(name).getByText(account, { exact: true }).first().waitFor();

  await t.test("a wrong token is refused with the platform's own words, and never shown", async () => {
    const c = card("Telegram");
    await c.getByRole("button", { name: "Connect", exact: true }).click();
    await c.getByLabel("Bot token").fill("123456789:AAwrong-token-wrong-token-wrong");
    await c.getByLabel("Channel").fill("@learn_mostafa");
    await c.getByRole("button", { name: "Connect", exact: true }).last().click();
    const alert = page.getByRole("alert").filter({ hasText: "Unauthorized" });
    await alert.waitFor();
    assert.doesNotMatch(await alert.innerText(), /AAwrong/);
    await c.getByRole("button", { name: "Cancel" }).click();
  });

  for (const [name, id, secret] of [["Facebook and Instagram", "App ID", "meta-secret"], ["YouTube", "Client ID (Desktop app)", "google-secret"]]) {
    await t.test(`${name}, through its sign-in page`, async () => {
      const c = card(name);
      await c.getByRole("button", { name: "Set up" }).click();
      await c.getByLabel(id).fill("100200300");
      await c.getByLabel("Secret").fill(secret);
      await c.getByRole("button", { name: "Save" }).click();
      await c.getByRole("button", { name: "Connect", exact: true }).click();
      await connected(name, name === "YouTube" ? "Mostafa ElSheikh" : "Learn with Mostafa");
    });
  }

  const forms = [
    ["Telegram", { "Bot token": TOKENS.telegram, Channel: "t.me/learn_mostafa" }, "Learn with Mostafa"],
    ["Discord", { "Webhook address": `https://discord.com/api/webhooks/998877665544/${TOKENS.discord}` }, "Lessons"],
    ["Mastodon", { "Your server": "social.example" }, "@mostafa@social.example"],
    ["Bluesky", { Handle: "mostafa.bsky.social", "App password": TOKENS.bluesky }, "@mostafa.bsky.social"],
    ["WordPress", { "Site address": "blog.example" }, "Mostafa’s blog"],
    ["DEV", { "API key": TOKENS.dev }, "@mostafa"],
    ["LinkedIn", { "Access token": TOKENS.linkedin }, "Mostafa ElSheikh"],
    ["Threads", { "Access token": TOKENS.threads }, "@mostafa"],
  ];
  for (const [name, fields, account] of forms) {
    await t.test(name, async () => {
      const c = card(name);
      await c.getByRole("button", { name: "Connect", exact: true }).click();
      for (const [label, value] of Object.entries(fields)) await c.getByLabel(label).fill(value);
      await c.getByRole("button", { name: /^(Connect|Continue in the browser)$/ }).last().click();
      await connected(name, account);
    });
  }
  await page.getByLabel("Cloud for Instagram and Threads").selectOption("cloud-tests");
  await card("LinkedIn").getByText(/connect again before/).waitFor();
  await shot("accounts");
});

test("publishes one post to every platform, each in its own way", async () => {
  await tab("New post");
  await page.locator("input[type=file][multiple]").setInputFiles(["slide.png", "lesson.mp4", "notes.pdf"].map(fixture));
  await until("the files are ready", async () => (await page.getByLabel("Caption", { exact: true }).count()) >= 2 && !(await page.locator("progress").count()), 90_000);
  await page.getByPlaceholder("What do you want to say?").fill(TEXT);
  await page.getByLabel("Caption", { exact: true }).first().fill("المشكلة");
  await page.getByPlaceholder(/^Describe the picture/).fill("Two charges for one order");
  await page.getByPlaceholder(/^Video title/).fill("Idempotency في دقيقة");
  await page.getByLabel("Subtitles for lesson").setInputFiles(fixture("lesson.vtt"));
  await page.getByText(/^Subtitles \(ar\): lesson\.vtt$/).waitFor();
  await onlyFor(Object.keys(LABELS));

  const settings = async (platform) => {
    await target(platform).getByRole("button", { name: "Settings" }).click();
    return target(platform);
  };
  const youtube = await settings("youtube");
  const playlist = youtube.getByRole("combobox", { name: /^Playlist/ });
  await playlist.selectOption({ label: "New playlist…" });
  await youtube.getByLabel("New playlist's name").fill("Microservices بالعربي");
  await youtube.getByRole("button", { name: "Create on YouTube" }).click();
  await until("the new playlist is picked", async () => /^PL-\d+$/.test(await playlist.inputValue()));
  await (await settings("telegram")).getByLabel("Arrives without a sound").check();
  await (await settings("mastodon")).getByLabel("Who sees it").selectOption("unlisted");
  await (await settings("threads")).getByLabel("Topic (optional)").fill("Backend");
  await (await settings("dev")).getByLabel(/^Tags/).fill("kafka, architecture");
  const wordpress = await settings("wordpress");
  assert.equal(await wordpress.getByLabel("Title").inputValue(), "إزاي نمنع الخصم مرتين؟");
  await wordpress.getByLabel(/as a draft/).check();
  await shot("compose");
  await publish("Publish now");

  await until("everything is out", async () => (await jobs()).every((j) => ["published", "failed", "check"].includes(j.state)), 60_000);
  const done = await jobs();
  assert.deepEqual(done.filter((j) => j.state !== "published" || j.results.some((r) => r.warning)), []);
  assert.equal(done.length, 11);
  await page.getByText(/^Published/).nth(10).waitFor();
  await shot("queue");

  const { posts, uploads, lent, playlists } = await world();
  assert.deepEqual(posts.facebook.map((p) => p.title ?? p.text).sort(), ["Idempotency في دقيقة", TEXT].sort());
  assert.equal(uploads.find((u) => u.platform === "facebook" && u.caption).caption, "المشكلة");
  assert.deepEqual([posts.instagram[0].kind, posts.instagram[0].items], ["CAROUSEL", 2]);
  assert.equal(posts.youtube[0].playlistId, playlists.find((p) => p.title === "Microservices بالعربي").id);
  assert.match(uploads.find((u) => u.captions && u.platform === "youtube").captions, /"language":"ar"[\s\S]*WEBVTT[\s\S]*أهلا بيكم/);
  // The picture and video as one album, then the document.
  assert.deepEqual(posts.telegram.map((p) => [p.method, p.files.length, p.silent]).reverse(), [["sendMessage", 0, true], ["sendMediaGroup", 2, true], ["sendDocument", 1, true]]);
  assert.equal(posts.telegram[0].files[0].name, "notes.pdf");
  assert.deepEqual(posts.discord.map((p) => p.files.length).reverse(), [2, 1]);
  assert.deepEqual(posts.mastodon.map((p) => [p.visibility, p.lang]), [["unlisted", "ar"], ["unlisted", "ar"]]);
  assert.equal(posts.bluesky.at(-1).record.facets[0].features[0].tag, "kafka");
  assert.equal(posts.bluesky[0].record.embed.captions[0].lang, "ar");
  assert.ok(posts.bluesky[0].record.reply);
  assert.equal(posts.linkedin.length, 3);
  assert.deepEqual([posts.threads[0].kind, posts.threads[0].items, posts.threads[0].topic], ["CAROUSEL", 2, "Backend"]);
  assert.equal(posts.wordpress[0].status, "draft");
  assert.deepEqual([posts.dev[0].published, posts.dev[0].tags], [true, ["kafka", "architecture"]]);
  assert.deepEqual(lent, [], "files lent through the cloud are taken down");
});

test("opens X's own share page with the text", async () => {
  await tab("New post");
  await page.getByPlaceholder("What do you want to say?").fill("Retries need idempotency & care");
  const x = page.getByRole("region", { name: "Share on X" });
  await x.getByText("31 / 280").waitFor();
  await x.getByRole("link", { name: "Open X with this text" }).click();
  await until("the browser opens", async () => (await world()).opened.at(-1).startsWith("https://x.com/"));
  assert.equal(new URL((await world()).opened.at(-1)).searchParams.get("text"), "Retries need idempotency & care");
});

test("keeps the time: Facebook holds its post, the Mac sends Telegram's", async () => {
  await page.getByPlaceholder("What do you want to say?").fill("موعد الدرس الجاي");
  await onlyFor(["facebook", "telegram"]);
  await page.getByLabel("At a time").check();
  await publish("Schedule");
  await row("موعد الدرس الجاي", "Facebook").getByText(/^Facebook posts it/).waitFor();
  await row("موعد الدرس الجاي", "Telegram").getByText(/^Waiting for/).waitFor();
  await page.getByText(/Posts for Telegram go out from this Mac/).waitFor();
  let { posts } = await world();
  assert.ok(posts.facebook[0].at * 1000 > Date.now());
  assert.notEqual(posts.telegram[0].text, "موعد الدرس الجاي");
  const at = posts.facebook[0].at * 1000;
  await app.evaluate((_, ms) => globalThis.e2e.advance(ms), at - Date.now() + 60_000);
  await until("Telegram's post is out", async () => (await world()).posts.telegram[0].text === "موعد الدرس الجاي");
  await row("موعد الدرس الجاي", "Telegram").getByText(/^Published/).waitFor();
});

test("says why a post failed, and posts it again when asked", async () => {
  await tab("New post");
  await page.getByPlaceholder("What do you want to say?").fill("تجربة الخطأ");
  await onlyFor(["discord"]);
  await page.getByLabel("Now", { exact: true }).check();
  await app.evaluate(() => globalThis.e2e.refuse("discord.com", "Missing Permissions"));
  await publish("Publish now");
  const failed = row("تجربة الخطأ", "Discord");
  await failed.getByText("Not posted").waitFor();
  assert.match(await failed.innerText(), /Missing Permissions/);
  await failed.getByRole("button", { name: "Post now" }).click();
  await failed.getByText(/^Published/).waitFor();
  assert.equal((await world()).posts.discord.filter((p) => p.text === "تجربة الخطأ").length, 1);
});

test("manages the posts that are already out", async (t) => {
  await tab("All posts");
  const item = (text, platform) => page.getByRole("main").getByRole("listitem").filter({ hasText: text }).filter({ has: page.getByTitle(LABELS[platform], { exact: true }) }).first();
  await item(TEXT.split("\n")[0], "mastodon").waitFor();
  await shot("library");

  await t.test("changes a text on Telegram", async () => {
    await item("موعد الدرس الجاي", "telegram").getByRole("button", { name: "Edit" }).click();
    await page.getByRole("dialog").getByRole("textbox").last().fill("اتغير موعد الدرس");
    await page.getByRole("button", { name: "Save on Telegram" }).click();
    await item("اتغير موعد الدرس", "telegram").waitFor();
    assert.equal((await world()).posts.telegram[0].text, "اتغير موعد الدرس");
  });
  await t.test("reads, answers and likes a comment on Mastodon", async () => {
    await item(TEXT.split("\n")[0], "mastodon").getByRole("button", { name: "Comments" }).click();
    const dialog = page.getByRole("dialog");
    const comment = dialog.getByRole("listitem").filter({ hasText: "إيه الفرق" });
    await comment.getByRole("button", { name: "Like" }).click();
    await comment.getByText("Liked").waitFor();
    await comment.getByRole("button", { name: "Answer" }).click();
    await dialog.getByLabel("Your answer").fill("الـ retry لوحده بيكرر العملية");
    await shot("comments");
    await dialog.getByRole("button", { name: "Send" }).click();
    await dialog.getByRole("listitem").filter({ hasText: "بيكرر العملية" }).waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual((await world()).replies.map((r) => [r.to, r.like ?? r.text]), [["c1", true], ["c1", "@sara الـ retry لوحده بيكرر العملية"]]);
  });
  await t.test("deletes on Bluesky only after asking", async () => {
    const before = (await world()).posts.bluesky.length;
    await item(TEXT.split("\n")[0], "bluesky").getByRole("button", { name: "Delete" }).click();
    assert.equal((await world()).posts.bluesky.length, before);
    await page.getByRole("button", { name: "Delete for good" }).click();
    await until("the post is gone", async () => (await world()).posts.bluesky.length === before - 1);
  });
  await t.test("unpublishes on DEV, which lets no app delete", async () => {
    await item("إزاي نمنع", "dev").getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Unpublish" }).click();
    await until("the article is a draft", async () => (await world()).posts.dev[0].published === false);
  });
});

test("keeps accounts and history after a restart, and every token out of sight", async () => {
  const before = await jobs();
  await app.close();
  const secrets = [...Object.values(TOKENS), BLUESKY_SESSION, "meta-secret", "google-secret", "google-refresh"];
  for (const file of fs.readdirSync(data).filter((f) => f.endsWith(".json"))) {
    const text = fs.readFileSync(path.join(data, file), "utf8");
    for (const s of secrets) assert.ok(!text.includes(s), `${file} holds ${s}`);
  }
  await launch();
  await tab("Accounts");
  await page.getByText("@mostafa.bsky.social", { exact: true }).waitFor();
  assert.deepEqual((await jobs()).map((j) => j.state), before.map((j) => j.state));
  const seen = await page.evaluate(() => Promise.all(["snapshot", "library"].map((m) => window.learnStudioDesktop.social.call(m))).then(JSON.stringify));
  for (const s of secrets) assert.ok(!seen.includes(s), `the page can read ${s}`);
  assert.deepEqual(problems, []);
});
