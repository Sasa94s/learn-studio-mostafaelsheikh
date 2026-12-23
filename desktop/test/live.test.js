"use strict";

const test = require("node:test");
const { afterEach } = test;
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const amf0 = require("../src/live/amf0");
const { TYPE, writeMessage, createReader } = require("../src/live/chunks");
const { parseIngest, publish, RtmpRefused } = require("../src/live/rtmpClient");
const { createDestination } = require("../src/live/destination");
const { createLiveService, KEYS } = require("../src/live/service");
const { parseNetworkQuality, measureUpload } = require("../src/live/uploadSpeed");

const until = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = check();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("Timed out waiting.");
};
const memorySecrets = () => {
  const data = {};
  return { data, get: (k) => data[k] ?? null, set: (k, v) => void (data[k] = v) };
};

/** What a test leaves open when it fails would keep the whole run waiting. */
const leftOpen = new Set();
afterEach(async () => {
  for (const close of leftOpen) await close();
  leftOpen.clear();
});

/** A small RTMP server on this machine: takes one publisher per connection and keeps its messages. */
async function rtmpServer({ refuse = false, silent = false, stuck = false } = {}) {
  const connections = [];
  const server = net.createServer((socket) => {
    const c = { socket, commands: [], media: [], closed: false };
    connections.push(c);
    let hello = Buffer.alloc(0);
    let up = false;
    const send = (type, payload, chunkStreamId = 3) => socket.write(writeMessage({ chunkStreamId, type, payload }, 128));
    const reader = createReader((m) => {
      if (m.type !== TYPE.COMMAND_AMF0) return void c.media.push(m);
      const [name, id, , ...rest] = amf0.decodeAll(m.payload);
      c.commands.push([name, ...rest]);
      if (name === "connect") {
        const four = Buffer.alloc(4);
        four.writeUInt32BE(2_500_000);
        send(TYPE.WINDOW_ACK_SIZE, four, 2);
        send(TYPE.COMMAND_AMF0, amf0.encode("_result", id, { fmsVer: "FMS/3,0,1,123" }, { level: "status", code: "NetConnection.Connect.Success" }));
      } else if (name === "createStream") send(TYPE.COMMAND_AMF0, amf0.encode("_result", id, null, 1));
      else if (name === "publish") {
        send(
          TYPE.COMMAND_AMF0,
          amf0.encode("onStatus", 0, null, refuse ? { level: "error", code: "NetStream.Publish.BadName", description: "Bad key" } : { level: "status", code: "NetStream.Publish.Start" })
        );
        if (stuck) socket.pause();
      }
    });
    socket.on("data", (d) => {
      if (silent) return;
      if (up) return reader.push(d);
      hello = Buffer.concat([hello, d]);
      if (hello.length >= 1537 && !c.greeted) {
        c.greeted = true;
        socket.write(Buffer.concat([Buffer.from([3]), crypto.randomBytes(1536), hello.subarray(1, 1537)]));
      }
      if (hello.length >= 3073) {
        up = true;
        if (hello.length > 3073) reader.push(hello.subarray(3073));
      }
    });
    socket.on("error", () => {});
    socket.on("close", () => (c.closed = true));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const close = () => {
    leftOpen.delete(close);
    for (const c of connections) c.socket.destroy();
    return new Promise((r) => server.close(r));
  };
  leftOpen.add(close);
  return {
    port,
    url: `rtmp://127.0.0.1:${port}/live`,
    connections,
    close,
  };
}

const config = (shape = "landscape") => ({
  kind: "config",
  shape,
  avcC: Buffer.from([1, 0x64, 0, 0x28, 0xff]),
  asc: Buffer.from([0x11, 0x90]),
  metadata: { width: 1920, height: 1080, framerate: 30, videoBitrate: 6e6, audioBitrate: 128e3, sampleRate: 48000 },
});
const frame = (timestamp, key = false, shape = "landscape", size = 50) => ({ kind: "video", shape, key, timestamp, data: Buffer.alloc(size, 7) });
const sound = (timestamp) => ({ kind: "audio", timestamp, data: Buffer.alloc(20, 9) });

test("AMF0 values survive a round trip", () => {
  const values = ["connect", 1, { app: "live2", ok: true, none: null, deep: { n: 1.5 } }, "س".repeat(40_000)];
  assert.equal(JSON.stringify(amf0.decodeAll(amf0.encode(...values))), JSON.stringify(values));
  assert.throws(() => amf0.decodeAll(Buffer.from([2, 0, 9, 65])), /ended early/);
});

test("chunks: any size, any split, and times past 4 h 39 min", () => {
  const got = [];
  const reader = createReader((m) => got.push(m));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  const big = crypto.randomBytes(20_000);
  const bytes = Buffer.concat([
    writeMessage({ chunkStreamId: 2, type: TYPE.SET_CHUNK_SIZE, payload: size }, 128),
    writeMessage({ chunkStreamId: 6, type: TYPE.VIDEO, streamId: 1, timestamp: 40, payload: big }, 4096),
    writeMessage({ chunkStreamId: 6, type: TYPE.VIDEO, streamId: 1, timestamp: 0xffffff + 40, payload: big }, 4096),
    writeMessage({ chunkStreamId: 4, type: TYPE.AUDIO, streamId: 1, timestamp: 0xffffff - 1, payload: Buffer.from([1, 2]) }, 4096),
  ]);
  for (let at = 0; at < bytes.length; at += 777) reader.push(bytes.subarray(at, at + 777));
  assert.deepEqual(got.map((m) => m.timestamp), [40, 0xffffff + 40, 0xffffff - 1]);
  assert.ok(got[0].payload.equals(big) && got[1].payload.equals(big));
});

test("addresses: a key apart, or at the end of the address", () => {
  assert.deepEqual(parseIngest("rtmps://a.rtmps.youtube.com/live2", " abcd-1234 "), {
    secure: true, host: "a.rtmps.youtube.com", port: 443, app: "live2", streamName: "abcd-1234", tcUrl: "rtmps://a.rtmps.youtube.com/live2",
  });
  const fb = parseIngest("rtmps://live-api-s.facebook.com:443/rtmp/FB-1-0-Ab?s_bl=1&s_ps=1");
  assert.equal(fb.app, "rtmp");
  assert.equal(fb.streamName, "FB-1-0-Ab?s_bl=1&s_ps=1");
  assert.equal(parseIngest("rtmp://x.test/app/", "k").port, 1935);
  assert.throws(() => parseIngest("https://x.test/live", "k"), /rtmps/);
  assert.throws(() => parseIngest("rtmp://x.test/live"), /key is missing|app name/);
  assert.throws(() => parseIngest("rtmp://x.test", "k"), /app name/);
});

test("publishes, and tells the server when it is over", async () => {
  const server = await rtmpServer();
  const p = await publish(parseIngest(server.url, "key1"));
  p.sendVideo(Buffer.from([0x17, 1, 0, 0, 0, 5]), 33);
  p.close();
  const c = server.connections[0];
  await until(() => c.closed);
  assert.deepEqual(c.commands.map((x) => x[0]), ["connect", "releaseStream", "FCPublish", "createStream", "publish", "FCUnpublish", "deleteStream"]);
  assert.deepEqual(c.commands[4].slice(1), ["key1", "live"]);
  assert.equal(c.media[0].timestamp, 33);
  await server.close();
});

test("a refused key, a silent server and no server say so", async () => {
  const bad = await rtmpServer({ refuse: true });
  await assert.rejects(publish(parseIngest(bad.url, "secret-key")), (e) => e instanceof RtmpRefused && /Bad key/.test(e.message) && !e.message.includes("secret-key"));
  await bad.close();
  const quiet = await rtmpServer({ silent: true });
  await assert.rejects(publish(parseIngest(quiet.url, "k"), { timeoutMs: 50 }), /in time/);
  await quiet.close();
  await assert.rejects(publish(parseIngest(quiet.url, "k")), /refused the connection/);
});

test("a destination starts at a key frame, with times from 0", async () => {
  const server = await rtmpServer();
  const d = createDestination({ id: "a", target: parseIngest(server.url, "k"), videoBitrate: () => 6e6 });
  d.push(config());
  d.start();
  await until(() => d.state === "live");
  d.push(sound(990));
  d.push(frame(1000));
  d.push(frame(1033, true));
  d.push(sound(1040));
  d.push(frame(1066));
  const { media } = server.connections[0];
  await until(() => media.length >= 6);
  assert.deepEqual(media.map((m) => [m.type, m.timestamp]), [[18, 0], [9, 0], [8, 0], [9, 0], [8, 7], [9, 33]]);
  assert.equal(media[1].payload[1], 0, "the decoder configuration goes first");
  d.stop();
  assert.equal(d.state, "ended");
  await server.close();
});

test("a lost connection comes back by itself; a wrong key does not loop", async () => {
  const server = await rtmpServer();
  const states = [];
  const d = createDestination({ id: "a", target: parseIngest(server.url, "k"), videoBitrate: () => 6e6, setTimer: (fn) => setTimeout(fn, 5), onChange: () => states.push(d.state) });
  d.push(config());
  d.start();
  await until(() => d.state === "live");
  server.connections[0].socket.destroy();
  // It can be back sooner than a poll would see it gone.
  await until(() => states.length === 3);
  assert.deepEqual(states, ["live", "reconnecting", "live"]);
  d.push(frame(9000, true));
  await until(() => server.connections[1].media.length >= 3);
  assert.equal(server.connections[1].media[3 - 1].timestamp, 0);
  assert.equal(d.stats().reconnects, 1);
  d.stop();
  await server.close();

  const bad = await rtmpServer({ refuse: true });
  const e = createDestination({ id: "b", target: parseIngest(bad.url, "k"), videoBitrate: () => 6e6 });
  e.start();
  await until(() => e.state === "failed");
  assert.equal(bad.connections.length, 1);
  await bad.close();
});

test("a slow platform drops its own pictures and picks up at a key frame", () => {
  const sent = [];
  let buffered = 0;
  const link = { sendVideo: (p, t) => sent.push(t), sendAudio: () => {}, sendMetadata: () => {}, buffered: () => buffered, bytesSent: () => 0, close: () => {} };
  const d = createDestination({ id: "a", target: {}, videoBitrate: () => 8000, connect: () => ({ then: (ok) => ok(link) }) });
  d.push(config());
  d.start();
  d.push(frame(0, true));
  buffered = 3001; // over 3 s at 1000 bytes a second
  d.push(frame(33));
  d.push(frame(66, true));
  buffered = 700;
  d.push(frame(100));
  d.push(frame(133, true));
  d.push(frame(166));
  assert.deepEqual(sent, [0, 0, 133, 166]);
  assert.equal(d.stats().dropped, 3);
});

/** A service with a scripted network and one YouTube and one Facebook account. */
function liveSetup(answer = () => ({})) {
  const calls = [];
  const secrets = memorySecrets();
  const active = [];
  const accounts = { yt: { id: "yt", platform: "youtube", externalId: "UC1", name: "Channel" }, fb: { id: "fb", platform: "facebook", externalId: "99", name: "Page" } };
  const service = createLiveService({
    secrets,
    social: { account: (id) => accounts[id] || null, accessToken: async (id) => `tok-${id}` },
    onActive: (on) => active.push(on),
    fetch: async (url, init = {}) => {
      const c = { url: String(url), method: init.method || "GET", headers: new Headers(init.headers), body: init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : init.body && JSON.parse(init.body) };
      calls.push(c);
      const a = answer(c);
      return new Response(JSON.stringify(a.body || a), { status: a.status || 200 });
    },
  });
  return { service, calls, secrets, active };
}

test("keys are saved but never given back, and never follow a changed address", () => {
  const { service, secrets } = liveSetup();
  assert.deepEqual(service.saveKey("x", { url: "rtmps://x.test/app", key: "very-secret" }), { x: { url: "rtmps://x.test/app", hasKey: true } });
  assert.ok(!JSON.stringify(service.savedKeys()).includes("very-secret"));
  service.saveKey("x", { url: "rtmps://x.test/app", key: "" });
  assert.equal(JSON.parse(secrets.data[KEYS]).x.key, "very-secret");
  assert.throws(() => service.saveKey("x", { url: "rtmps://evil.test/app", key: "" }), /key/);
  assert.deepEqual(service.saveKey("x", null), {});
});

test("one live goes to several platforms, each with its own shape", async () => {
  const [a, b] = [await rtmpServer(), await rtmpServer()];
  const { service, active } = liveSetup();
  service.saveKey("x", { url: a.url, key: "k1" });
  service.saveKey("instagram", { url: b.url, key: "k2" });
  await assert.rejects(service.start({ outputs: [{ id: "custom", platform: "custom", shape: "landscape" }] }), /no stream key/);
  assert.equal(service.active, false);
  await service.start({ outputs: [{ id: "x", platform: "x", shape: "landscape" }, { id: "instagram", platform: "instagram", shape: "portrait" }], bitrates: { landscape: 6e6, portrait: 4e6 } });
  await assert.rejects(service.start({ outputs: [] }), /already running/);
  service.packet(config("landscape"));
  service.packet(config("portrait"));
  await until(() => service.status().outputs.every((o) => o.state === "live"));
  service.packet({ kind: "video", shape: "landscape", key: true, timestamp: 0, data: new Uint8Array(100).buffer });
  service.packet({ kind: "video", shape: "portrait", key: true, timestamp: 0, data: new Uint8Array(200).buffer });
  service.packet({ kind: "audio", timestamp: 5, data: new Uint8Array(10).buffer });
  service.packet({ kind: "video", shape: "portrait", timestamp: 1, data: "nonsense" });
  await until(() => a.connections[0].media.length === 5 && b.connections[0].media.length === 5);
  assert.equal(a.connections[0].media[3].payload.length, 105);
  assert.equal(b.connections[0].media[3].payload.length, 205);
  service.stopOne("x");
  await until(() => a.connections[0].closed);
  assert.equal(service.active, true);
  assert.deepEqual(await service.stop(), { problems: [] });
  assert.deepEqual(active, [true, false]);
  await Promise.all([a.close(), b.close()]);
});

test("YouTube and Facebook lives are made through the accounts and ended after", async () => {
  const [a, b] = [await rtmpServer(), await rtmpServer()];
  const { service, calls } = liveSetup((c) => {
    if (c.url.includes("/liveStreams?")) return { id: "st1", cdn: { ingestionInfo: { rtmpsIngestionAddress: a.url, streamName: "ykey" } } };
    if (c.url.includes("/liveBroadcasts?part")) return { id: "bc1" };
    if (c.url.endsWith("/live_videos")) return { id: "lv1", secure_stream_url: "rtmps://127.0.0.1:1/rtmp/FB-1" };
    return { id: "ok" };
  });
  const result = await service.start({
    outputs: [
      { id: "youtube", platform: "youtube", shape: "landscape", accountId: "yt", title: "Lesson", privacy: "surprise" },
      { id: "facebook", platform: "facebook", shape: "landscape", accountId: "fb", title: "Lesson", description: "D", privacy: "public" },
    ],
  });
  assert.equal(result.watch.youtube, "https://www.youtube.com/watch?v=bc1");
  const made = calls.find((c) => c.url.includes("/liveBroadcasts?part"));
  assert.equal(made.body.status.privacyStatus, "private", "an unclear privacy is private");
  assert.equal(made.headers.get("authorization"), "Bearer tok-yt");
  assert.deepEqual(calls.find((c) => c.url.endsWith("/99/live_videos")).body, { status: "LIVE_NOW", title: "Lesson", description: "D" });
  assert.deepEqual(await service.stop(), { problems: [] });
  assert.ok(calls.some((c) => c.url.includes("broadcastStatus=complete&id=bc1")));
  assert.ok(calls.some((c) => c.url.endsWith("/lv1") && c.body.end_live_video === "true"));
  await Promise.all([a.close(), b.close()]);
});

test("one platform refusing does not stop the others, and says how to fix it", async () => {
  const a = await rtmpServer();
  const refused = { status: 403, body: { error: { message: "The user is not enabled for live streaming." } } };
  const { service, active } = liveSetup(() => refused);
  service.saveKey("x", { url: a.url, key: "k" });
  const yt = { id: "youtube", platform: "youtube", shape: "landscape", accountId: "yt", title: "T" };
  const { failures } = await service.start({ outputs: [yt, { id: "x", platform: "x", shape: "landscape" }] });
  assert.match(failures.youtube, /youtube\.com\/features/);
  await until(() => service.status().outputs[0].state === "live");
  await service.stop();
  await assert.rejects(service.start({ outputs: [yt] }), /live streaming is not on/);
  assert.equal(service.active, false);
  assert.equal(active.at(-1), false);
  await a.close();
});

test("a live that is not ended says so, and one with no page left ends itself", async () => {
  const { service } = liveSetup((c) =>
    c.url.endsWith("/live_videos") ? { id: "lv1", secure_stream_url: "rtmps://127.0.0.1:1/rtmp/FB-1" } : { status: 500, body: { error: { message: "down" } } }
  );
  await service.start({ outputs: [{ id: "facebook", platform: "facebook", shape: "landscape", accountId: "fb", title: "T", privacy: "private" }] });
  assert.match((await service.stop()).problems[0], /Page: .*End it on the platform/);

  let clock = 0;
  const a = await rtmpServer();
  const lonely = createLiveService({ secrets: memorySecrets(), social: {}, now: () => clock, watchEveryMs: 5 });
  lonely.saveKey("x", { url: a.url, key: "k" });
  await lonely.start({ outputs: [{ id: "x", platform: "x", shape: "landscape" }] });
  clock = 21_000;
  await until(() => !lonely.active);
  await a.close();
});

test("reads the macOS upload test", async () => {
  assert.equal(parseNetworkQuality('{"ul_throughput": 23456789.4, "dl_throughput": 1}'), 23_456_789);
  assert.equal(parseNetworkQuality("no"), null);
  assert.equal(await measureUpload({ platform: "darwin", run: (_c, _a, _o, done) => done(null, '{"ul_throughput": 5000000}') }), 5_000_000);
  await assert.rejects(measureUpload({ platform: "linux" }), /macOS/);
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("ffmpeg, as an RTMP server, receives a stream it can decode", { skip: !hasFfmpeg && "ffmpeg is not installed" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-live-"));
  const source = path.join(dir, "in.flv");
  const out = path.join(dir, "out.flv");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-t", "3", "-c:v", "libx264", "-preset", "ultrafast", "-bf", "0", "-g", "60", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2", source]);
  // The FLV's tags, back to the packets the page would send.
  const flv = fs.readFileSync(source);
  const packets = [];
  let avcC = null;
  let asc = null;
  for (let at = 13; at + 11 <= flv.length; ) {
    const type = flv[at];
    const size = flv.readUIntBE(at + 1, 3);
    const time = flv.readUIntBE(at + 4, 3);
    const body = flv.subarray(at + 11, at + 11 + size);
    if (type === 9 && body[1] === 0) avcC = body.subarray(5);
    else if (type === 9 && body[1] === 1) packets.push({ kind: "video", shape: "landscape", key: body[0] >> 4 === 1, timestamp: time, data: body.subarray(5) });
    else if (type === 8 && body[1] === 0) asc = body.subarray(2);
    else if (type === 8) packets.push({ kind: "audio", timestamp: time, data: body.subarray(2) });
    at += 11 + size + 4;
  }
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const server = spawn("ffmpeg", ["-v", "error", "-listen", "1", "-i", `rtmp://127.0.0.1:${port}/live/key`, "-c", "copy", out]);
  leftOpen.add(() => server.kill("SIGKILL"));
  // All 3 seconds go out at once here, which must not look like a slow network (macOS buffers less).
  const service = createLiveService({ secrets: memorySecrets(), social: {} });
  service.saveKey("custom", { url: `rtmp://127.0.0.1:${port}/live`, key: "key" });
  await new Promise((r) => setTimeout(r, 700));
  await service.start({ outputs: [{ id: "custom", platform: "custom", shape: "landscape" }], bitrates: { landscape: flv.length * 8 } });
  service.packet({ ...config(), avcC, asc });
  await until(() => service.status().outputs[0].state === "live");
  for (const p of packets) service.packet(p);
  assert.equal(service.status().outputs[0].dropped, 0);
  await service.stop();
  await new Promise((r) => server.on("close", r));
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_streams", "-of", "json", out]).toString());
  const video = probe.streams.find((s) => s.codec_type === "video");
  const audio = probe.streams.find((s) => s.codec_type === "audio");
  assert.equal(video.codec_name, "h264");
  assert.equal(Number(video.nb_read_frames), packets.filter((p) => p.kind === "video").length);
  assert.equal(audio.codec_name, "aac");
  assert.equal(execFileSync("ffmpeg", ["-v", "error", "-i", out, "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] }).toString(), "");
  fs.rmSync(dir, { recursive: true });
});
