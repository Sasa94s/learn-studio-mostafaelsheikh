"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { connector } = require("./connectors");

/**
 * The queue of posts, kept in one file so that it survives restarts, and the clock that works
 * through it. Each job is one account's share of a post.
 *
 * Some platforms hold a scheduled post themselves (`hold` in their connector), so those are handed
 * over early and then do not need this Mac. The others have no scheduling: this app posts at their
 * time, so the Mac must be on and awake. A post whose time passed meanwhile goes out as soon as
 * the Mac is back, unless it is later than `lateMinutes`; then it waits for the person.
 *
 * States: waiting → running → published, or → scheduled (the platform holds it) → published.
 * failed: nothing more was posted. check: it may be live, so it is never repeated by itself.
 * missed: too late to post without asking.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_ATTEMPTS = 5;
const KEEP_DONE = 200;

const DEFAULT_PREFS = { lateMinutes: 60, keepAwake: false, imageHost: null };

/**
 * Whether the platform keeps this job's time once it is handed over. `near` is how far ahead the
 * time must be; `single` marks a platform that can hold one post but not a thread of them.
 */
function heldByPlatform(job, now) {
  const { hold } = connector(job.platform) || {};
  return !!hold && job.at !== null && job.at - now >= hold.near && !(hold.single && job.units.length > 1) && !job.units.some((u) => u.article && u.article.draft);
}

/** When a job should start, in ms. `far` is the longest a platform holds a post. */
function startTime(job, now) {
  if (job.at === null) return now;
  if (heldByPlatform(job, now)) return Math.max(now, job.at - (connector(job.platform).hold.far || Infinity));
  return job.at;
}

function readFile(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const jobs = (Array.isArray(data.jobs) ? data.jobs : []).filter((j) => j && typeof j.id === "string" && Array.isArray(j.units) && Array.isArray(j.results));
    return { jobs, prefs: { ...DEFAULT_PREFS, ...(data.prefs || {}) } };
  } catch (err) {
    // A damaged queue is kept aside rather than overwritten.
    if (err && err.code !== "ENOENT") {
      try {
        fs.renameSync(file, `${file}.damaged`);
      } catch {
        // Nothing to keep.
      }
    }
    return { jobs: [], prefs: { ...DEFAULT_PREFS } };
  }
}

/** Everything a unit sends: its files, their subtitles and its thumbnail. */
const unitFiles = (u) => [...u.media, ...u.media.map((m) => m.captions), u.thumbnail].filter(Boolean);

/** `publishUnit(job, unit, previousResult, report)` posts one unit and resolves with its result. */
function createQueue({ file, publishUnit, cancelResult, onChange = () => {}, now = Date.now }) {
  const state = readFile(file);
  const busy = new Set();

  function write() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(tmp, file);
    onChange();
  }

  // The app closed while posting: whether it went out is unknown.
  for (const job of state.jobs) {
    if (job.state !== "running") continue;
    job.state = "check";
    job.error = "Learn Studio closed while this was being posted. Check the platform before trying again.";
  }

  const find = (id) => state.jobs.find((j) => j.id === id) || null;
  const need = (id) => {
    const job = find(id);
    if (!job) throw new Error("This post is no longer in the queue.");
    return job;
  };

  async function run(job) {
    job.state = "running";
    job.error = null;
    job.progress = 0;
    write();
    try {
      for (let i = job.results.length; i < job.units.length; i++) {
        const report = (f) => {
          job.progress = (i + Math.max(0, Math.min(1, f))) / job.units.length;
          onChange();
        };
        const result = await publishUnit(job, job.units[i], job.results[i - 1] || null, report);
        job.results.push({ unitId: job.units[i].id, ...result });
        // Written after every unit, so trying again never repeats one that is up.
        write();
      }
      job.state = job.results.some((r) => r.scheduled) ? "scheduled" : "published";
      job.finishedAt = now();
    } catch (err) {
      job.error = err && err.message ? err.message : String(err);
      job.attempts += 1;
      if (err && err.uncertain) job.state = "check";
      else if (err && err.retryable && job.attempts < MAX_ATTEMPTS) {
        job.state = "waiting";
        job.nextTryAt = now() + 2 ** job.attempts * MINUTE;
      } else job.state = "failed";
    }
    job.progress = null;
    prune();
    write();
  }

  function prune() {
    const done = state.jobs.filter((j) => j.state === "published").sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
    const drop = new Set(done.slice(KEEP_DONE));
    if (drop.size) state.jobs = state.jobs.filter((j) => !drop.has(j));
  }

  /** Starts what is due, one job per platform at a time. Resolves when those jobs end. */
  function tick() {
    const t = now();
    const started = [];
    let changed = false;
    for (const job of [...state.jobs].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
      if (job.state === "scheduled" && job.at !== null && t >= job.at) {
        job.state = "published";
        changed = true;
      }
      if (job.state !== "waiting" || t < startTime(job, t) || t < (job.nextTryAt || 0)) continue;
      if (job.at !== null && t - job.at > state.prefs.lateMinutes * MINUTE) {
        job.state = "missed";
        job.error = "Its time passed while this Mac was off, asleep or offline.";
        changed = true;
        continue;
      }
      if (busy.has(job.platform)) continue;
      busy.add(job.platform);
      started.push(run(job).finally(() => busy.delete(job.platform)));
    }
    if (changed) write();
    return Promise.all(started);
  }

  return {
    list: () => structuredClone(state.jobs),
    prefs: () => ({ ...state.prefs }),
    setPrefs(patch) {
      Object.assign(state.prefs, patch);
      write();
    },
    /** Files that a job still needs. */
    files: () => [...new Set(state.jobs.filter((j) => j.state !== "published" && j.state !== "scheduled").flatMap((j) => j.units.flatMap((u) => unitFiles(u).map((m) => m.file))))],
    /** The next time this app itself must post something, or null. */
    nextLocal() {
      const times = state.jobs.filter((j) => j.state === "waiting").map((j) => Math.max(startTime(j, now()), j.nextTryAt || 0));
      return times.length ? Math.min(...times) : null;
    },
    add(jobs) {
      const made = jobs.map((j) => ({ ...j, id: crypto.randomUUID(), createdAt: now(), state: "waiting", results: [], attempts: 0, nextTryAt: 0, error: null, progress: null }));
      state.jobs.push(...made);
      write();
      return made.map((j) => j.id);
    },
    /**
     * Posts what is left of a job: at its time if that is still ahead, else now. `atOnce` drops the
     * time. For `check`, the person has looked at the platform first.
     */
    retry(id, atOnce = false) {
      const job = need(id);
      if (!["failed", "missed", "check", "waiting"].includes(job.state)) throw new Error("This post cannot be tried again.");
      Object.assign(job, { state: "waiting", attempts: 0, nextTryAt: 0, error: null });
      if (atOnce || (job.at !== null && job.at <= now())) job.at = null;
      write();
    },
    reschedule(id, at) {
      const job = need(id);
      if (!["failed", "missed", "waiting"].includes(job.state)) throw new Error("Only a post that has not gone out can be moved.");
      Object.assign(job, { state: "waiting", at, attempts: 0, nextTryAt: 0, error: null });
      write();
    },
    /** The person saw it on the platform. */
    markPublished(id) {
      const job = need(id);
      if (job.state !== "check") throw new Error("Only a post that needs checking can be marked.");
      Object.assign(job, { state: "published", error: null, finishedAt: now() });
      write();
    },
    /** Takes a post out of the queue; one that a platform is holding is deleted there first. */
    async remove(id) {
      const job = need(id);
      if (job.state === "running") throw new Error("This is being posted now.");
      // Part of the job may already be held by the platform.
      if (job.at !== null && job.at > now()) {
        while (job.results.some((r) => r.scheduled)) {
          const held = job.results.find((r) => r.scheduled);
          await cancelResult(job, held);
          job.results = job.results.filter((r) => r !== held);
          write();
        }
      }
      state.jobs = state.jobs.filter((j) => j !== job);
      write();
    },
    tick,
  };
}

module.exports = { MINUTE, DAY, DEFAULT_PREFS, startTime, heldByPlatform, unitFiles, createQueue };
