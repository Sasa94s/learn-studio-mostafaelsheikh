// The real test, in one page that runs from a double click with no network: read the video with
// both trackers, mark frames by hand without seeing either answer, then compare. Nothing leaves
// the computer; the saved result holds numbers only, no picture.
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import * as ort from "onnxruntime-web/wasm";
import { POINTS, random, report } from "./score.mjs";

const MAX_FPS = 15;
const MAX_FRAMES = 4000; // a long recording is read at fewer pictures a second
let FPS = MAX_FPS;
const MARKS = 60;
const SIZE = 128;
const FILL = 0.78; // the landmarks' share of the crop's side, the middle of what training used
const $ = (id) => document.getElementById(id);
const show = (id) => document.querySelectorAll("section").forEach((s) => (s.hidden = s.id !== id));
const video = $("video");
let box = null;
let runs = null;
let marks = [];
let frames = [];
let stop = false;
let key = "";

async function asset(id) {
  const raw = Uint8Array.from(atob($(id).textContent.trim()), (c) => c.charCodeAt(0));
  $(id).textContent = "";
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
const url = (bytes, type) => URL.createObjectURL(new Blob([bytes], { type }));

let trackers = null;
async function load() {
  if (trackers) return trackers;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = (await asset("ort-wasm")).buffer;
  const net = await ort.InferenceSession.create(await asset("face-onnx"));
  const files = { wasmLoaderPath: url(await asset("mp-js"), "text/javascript"), wasmBinaryPath: url(await asset("mp-wasm"), "application/wasm") };
  const task = await asset("mp-task");
  const make = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: task.slice(), delegate }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
  let delegate = "GPU";
  const mp = await make("GPU").catch(() => ((delegate = "CPU"), make("CPU")));
  return (trackers = { net, mp, delegate, shapes: JSON.parse($("shape-names").textContent) });
}

const avg = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const crop = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { willReadFrequently: true });

/** Our network on one frame, looking where the face was in the frame before. */
async function readOurs(t, b) {
  crop.fillRect(0, 0, SIZE, SIZE);
  crop.imageSmoothingQuality = "high";
  crop.drawImage(video, b.x - b.side / 2, b.y - b.side / 2, b.side, b.side, 0, 0, SIZE, SIZE);
  const px = crop.getImageData(0, 0, SIZE, SIZE).data;
  const x = new Float32Array(3 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 3; c++) x[c * SIZE * SIZE + i] = px[i * 4 + c] / 255;
  const out = await t.net.run({ image: new ort.Tensor("float32", x, [1, 3, SIZE, SIZE]) });
  const m = out.points.data;
  const p = Array.from({ length: m.length / 2 }, (_, i) => [b.x + (m[i * 2] - 0.5) * b.side, b.y + (m[i * 2 + 1] - 0.5) * b.side]);
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const shape = (n) => out.shapes.data[t.shapes.indexOf(n)];
  return {
    next: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, side: Math.max(x1 - x0, y1 - y0) / FILL },
    tongue: shape("tongueOut"),
    roll: shape("mouthRollLower"),
    points: { mouthR: p[48], mouthL: p[54], lipTop: p[62], lipBottom: p[66], eyeRTop: avg(p[37], p[38]), eyeRBottom: avg(p[40], p[41]), eyeLTop: avg(p[43], p[44]), eyeLBottom: avg(p[46], p[47]) },
  };
}

function readTheirs(t, ms) {
  const r = t.mp.detectForVideo(video, ms);
  const l = r.faceLandmarks?.[0];
  if (!l) return null;
  const at = (i) => [l[i].x * video.videoWidth, l[i].y * video.videoHeight];
  const roll = r.faceBlendshapes?.[0]?.categories.find((c) => c.categoryName === "mouthRollLower")?.score ?? 0;
  return { roll, tongue: 0, points: { mouthR: at(61), mouthL: at(291), lipTop: at(13), lipBottom: at(14), eyeRTop: at(159), eyeRBottom: at(145), eyeLTop: at(386), eyeLBottom: at(374) } };
}

const seek = (s) => new Promise((ok, bad) => {
  if (Math.abs(video.currentTime - s) < 1e-4 && video.readyState >= 2) return ok();
  video.addEventListener("seeked", ok, { once: true });
  video.addEventListener("error", bad, { once: true });
  video.currentTime = s;
});

// ------------------------------------------------------------------ 1. the video and the face box

$("file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  key = `motion-tracker-realtest:${f.name}:${f.size}`;
  video.src = URL.createObjectURL(f);
  try {
    await new Promise((ok, bad) => (video.addEventListener("loadeddata", ok, { once: true }), video.addEventListener("error", bad, { once: true })));
  } catch {
    return ($("start-note").textContent = "الفيديو ده مش بيفتح في المتصفح ده. جرّب Chrome، أو سجّله تاني من QuickTime.");
  }
  if (!Number.isFinite(video.duration)) {
    await seek(1e7);
  }
  FPS = Math.min(MAX_FPS, MAX_FRAMES / video.duration);
  await seek(0);
  drawStart();
  show("pick");
});

const start = $("start");
function drawStart() {
  start.width = video.videoWidth;
  start.height = video.videoHeight;
  const g = start.getContext("2d");
  g.drawImage(video, 0, 0);
  if (!box) return;
  g.strokeStyle = "#f2b84b";
  g.lineWidth = video.videoWidth / 250;
  g.strokeRect(box.x - box.side / 2, box.y - box.side / 2, box.side, box.side);
}
const inCanvas = (c, e) => {
  const r = c.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
};
start.addEventListener("pointerdown", (e) => {
  const [x0, y0] = inCanvas(start, e);
  start.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const [x1, y1] = inCanvas(start, ev);
    box = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, side: Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) };
    drawStart();
    $("read").disabled = box.side < 40;
  };
  start.addEventListener("pointermove", move);
  start.addEventListener("pointerup", () => start.removeEventListener("pointermove", move), { once: true });
});

// ------------------------------------------------------------------ 2. both trackers read it

$("read").addEventListener("click", async () => {
  show("reading");
  stop = false;
  try {
    const t = await load();
    const total = Math.floor(video.duration * FPS);
    const ours = [];
    const theirs = [];
    const ms = { ours: [], theirs: [] };
    let b = { x: box.x, y: box.y, side: box.side / FILL };
    const first = { ...b };
    for (let i = 0; i < total; i++) {
      if (stop) return show("pick");
      await seek((i + 0.5) / FPS);
      let t0 = performance.now();
      // Twice on the first frame: the drawn box is rough, the second look is centred.
      if (i === 0) b = (await readOurs(t, b)).next;
      let o = await readOurs(t, b);
      ms.ours.push(performance.now() - t0);
      const lost = o.next.side < first.side * 0.4 || o.next.side > first.side * 2.5 || Math.hypot(o.next.x - b.x, o.next.y - b.y) > b.side * 0.6;
      ours.push(lost ? null : { points: o.points, tongue: o.tongue, roll: o.roll });
      b = lost ? { ...first } : o.next;
      t0 = performance.now();
      theirs.push(readTheirs(t, Math.round(((i + 0.5) * 1000) / FPS)));
      ms.theirs.push(performance.now() - t0);
      if (i % 5 === 0) {
        $("bar").value = (i + 1) / total;
        $("count").textContent = `${Math.round(((i + 1) / total) * 100)}%`;
      }
    }
    const median = (v) => v.sort((p, q) => p - q)[Math.floor(v.length / 2)];
    runs = { ours, theirs, ms: { ours: median(ms.ours), theirs: median(ms.theirs) }, delegate: t.delegate };
    beginMarks(total);
  } catch (e) {
    $("start-note").textContent = `وقفت بسبب خطأ: ${e?.message ?? e}`;
    show("intro");
    throw e;
  }
});
$("stop").addEventListener("click", () => (stop = true));

// ------------------------------------------------------------------ 3. marks by hand

const NAMES = {
  mouthR: "طرف البق اللي على شمال الصورة", mouthL: "طرف البق اللي على يمين الصورة",
  lipTop: "نص الشفة اللي فوق، من الحرف الداخلي", lipBottom: "نص الشفة اللي تحت، من الحرف الداخلي (لو البق مقفول، نفس المكان)",
  eyeRTop: "العين اللي على شمال الصورة: نص الجفن اللي فوق", eyeRBottom: "العين اللي على شمال الصورة: نص الجفن اللي تحت",
  eyeLTop: "العين اللي على يمين الصورة: نص الجفن اللي فوق", eyeLBottom: "العين اللي على يمين الصورة: نص الجفن اللي تحت",
};
const pad = $("pad");
let at = 0;
let points = {};
let view = null;

function beginMarks(total) {
  // One random frame from each equal slice of the video, the same ones every time.
  const rnd = random(7);
  const n = Math.min(MARKS, total);
  frames = Array.from({ length: n }, (_, i) => Math.floor(((i + rnd()) * total) / n));
  marks = JSON.parse(localStorage.getItem(key) ?? "[]").filter((m) => frames.includes(m.index));
  at = 0;
  show("mark");
  nextMark();
}

async function nextMark() {
  while (at < frames.length && marks.some((m) => m.index === frames[at])) at++;
  if (at >= frames.length) return finish();
  points = {};
  ["tongue", "teeth", "hand"].forEach((k) => ($(k).checked = false));
  await seek((frames[at] + 0.5) / FPS);
  // Centred on where a tracker saw the face, only so it fills the pad. No tracker point is drawn.
  const seen = runs.theirs[frames[at]] ?? runs.ours[frames[at]];
  let side = Math.min(video.videoWidth, video.videoHeight);
  let c = [box.x, box.y];
  if (seen) {
    const all = Object.values(seen.points);
    c = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length];
    side = Math.hypot(seen.points.eyeRTop[0] - seen.points.eyeLTop[0], seen.points.eyeRTop[1] - seen.points.eyeLTop[1]) * 3;
  }
  // Moved a little at random, so the middle of the pad is not a hint.
  const rnd = random(frames[at] + 1);
  view = { x: c[0] - side / 2 + (rnd() - 0.5) * side * 0.12, y: c[1] - side / 2 + (rnd() - 0.5) * side * 0.12, side };
  pad.dataset.view = JSON.stringify({ ...view, frame: frames[at] }); // read by the page's own check
  drawPad();
}

function drawPad() {
  const g = pad.getContext("2d");
  g.fillStyle = "#111";
  g.fillRect(0, 0, pad.width, pad.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(video, view.x, view.y, view.side, view.side, 0, 0, pad.width, pad.height);
  const k = pad.width / view.side;
  for (const p of Object.values(points)) {
    const [x, y] = [(p[0] - view.x) * k, (p[1] - view.y) * k];
    g.strokeStyle = "#000";
    g.lineWidth = 4;
    for (const color of ["#000", "#f2b84b"]) {
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(x - 7, y);
      g.lineTo(x + 7, y);
      g.moveTo(x, y - 7);
      g.lineTo(x, y + 7);
      g.stroke();
      g.lineWidth = 1.5;
    }
  }
  const next = POINTS.find((p) => !points[p]);
  $("ask").textContent = next ? NAMES[next] : "تمام. علّم الخانات اللي تنطبق على الصورة، وبعدين دوس التالي.";
  $("next").disabled = !!next;
  $("undo").disabled = !Object.keys(points).length;
  $("done-count").textContent = `صورة ${at + 1} من ${frames.length}`;
  $("early").disabled = marks.length < 20;
}
pad.addEventListener("pointerdown", (e) => {
  const next = POINTS.find((p) => !points[p]);
  if (!next) return;
  const [x, y] = inCanvas(pad, e);
  points[next] = [view.x + (x / pad.width) * view.side, view.y + (y / pad.height) * view.side];
  drawPad();
});
const undo = () => {
  const last = [...POINTS].reverse().find((p) => points[p]);
  if (last) delete points[last];
  drawPad();
};
const accept = () => {
  if ($("next").disabled) return;
  marks.push({ index: frames[at], points, tongue: $("tongue").checked, lipUnderTeeth: $("teeth").checked, hand: $("hand").checked });
  localStorage.setItem(key, JSON.stringify(marks));
  at++;
  void nextMark();
};
$("undo").addEventListener("click", undo);
$("next").addEventListener("click", accept);
$("skip").addEventListener("click", () => (at++, void nextMark()));
$("early").addEventListener("click", finish);
addEventListener("keydown", (e) => {
  if ($("mark").hidden) return;
  if (e.key === "Enter") (e.preventDefault(), accept());
  if (e.key === "Backspace") (e.preventDefault(), undo());
  if (["1", "2", "3"].includes(e.key)) $(["tongue", "teeth", "hand"][e.key - 1]).click();
});

// ------------------------------------------------------------------ 4. the result

const LABELS = { lipOpening: "فتحة الشفايف", mouthWidth: "عرض البق", eyeOpening: "فتحة العين", lipPoints: "مكان الشفايف", lipPointsWithHand: "مكان الشفايف والإيد قدام الوش" };
const WINNER = { ours: "موديلنا", theirs: "MediaPipe", tie: "متعادلين", few: "صور قليلة" };
let result = null;

function finish() {
  result = { version: 1, model: $("model-name").textContent, video: { width: video.videoWidth, height: video.videoHeight, seconds: video.duration }, fps: FPS,
    ...report(marks, runs, [Math.round(FPS), Math.round(FPS * 10)]), msPerFrame: runs.ms, mediapipeRunsOn: runs.delegate, marks, answers: marks.map((m) => ({ ours: runs.ours[m.index], theirs: runs.theirs[m.index] })) };
  const f = (x, d = 1) => (x === null || x === undefined ? "-" : x.toFixed(d));
  const rows = [
    ...Object.entries(result.measures).map(([k, m]) => [`${LABELS[k]} (خطأ %)`, f(m.ours), f(m.theirs), WINNER[m.winner]]),
    ["لقط الوش", `${Math.round(result.found.ours * 100)}%`, `${Math.round(result.found.theirs * 100)}%`, ""],
    [`اللسان باين (${result.signs.tongue.count} صورة)`, f(result.signs.tongue.ours, 2), "مش بيقراه", ""],
    [`الشفة تحت السنان (${result.signs.lipUnderTeeth.count} صورة)`, f(result.signs.lipUnderTeeth.ours, 2), f(result.signs.lipUnderTeeth.theirs, 2), ""],
    ["رعشة والوش ساكن (%)", f(result.jitter.ours, 2), f(result.jitter.theirs, 2), ""],
    ["وقت الصورة (ms)", f(result.msPerFrame.ours), f(result.msPerFrame.theirs), ""],
  ];
  const body = $("rows");
  body.replaceChildren(...rows.map((r) => {
    const tr = document.createElement("tr");
    r.forEach((c, i) => {
      const el = document.createElement(i ? "td" : "th");
      el.textContent = c;
      tr.append(el);
    });
    return tr;
  }));
  $("compared").textContent = `اتقارنوا على ${result.compared} صورة إنت علّمتها.`;
  show("result");
}
$("save").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 1)], { type: "application/json" }));
  a.download = "motion-test-result.json";
  a.click();
});
