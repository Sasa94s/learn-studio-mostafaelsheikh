/**
 * The player inside a SCORM package, as plain ES2015 JavaScript with no dependencies, so it runs
 * in any learning management system's browser frame. It reads `window.LS_LESSON` from
 * lesson.js and talks to the SCORM 1.2 API (`window.API` in a parent or opener frame). Without
 * an LMS it still plays, and keeps nothing.
 *
 * The pure rules (`LS.normalize`, `LS.search`, `LS.stopAt`, `LS.seekLimit`, `LS.grade`) match
 * frontend/src/lib/interactive/player.ts; scorm.test.ts runs both and compares them.
 *
 * Every text from the lesson goes in through textContent; nothing is parsed as HTML.
 */
export const SCORM_PLAYER_JS = String.raw`(function (root) {
  "use strict";

  var LS = {};

  LS.normalize = function (text) {
    return String(text)
      .normalize("NFKC")
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
      .replace(/\u0640/g, "")
      .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
      .replace(/\u0649/g, "\u064A")
      .replace(/\u0629/g, "\u0647")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  };

  LS.search = function (segments, query) {
    var words = LS.normalize(query).split(" ").filter(Boolean);
    if (!words.length) return [];
    return segments
      .filter(function (s) {
        var hay = LS.normalize(s.text);
        return words.every(function (w) { return hay.indexOf(w) !== -1; });
      })
      .sort(function (a, b) { return a.startSec - b.startSec; })
      .map(function (s) { return s.id; });
  };

  LS.stopAt = function (quizzes, prev, next, answered) {
    if (next <= prev) return null;
    var sorted = quizzes.slice().sort(function (a, b) { return a.atSec - b.atSec; });
    for (var i = 0; i < sorted.length; i++) {
      var q = sorted[i];
      if (answered[q.id]) continue;
      if (q.atSec > next) break;
      if (q.atSec > prev || (prev === 0 && q.atSec === 0)) return q.id;
    }
    return null;
  };

  LS.seekLimit = function (quizzes, duration, answered) {
    var limit = duration;
    quizzes.forEach(function (q) {
      if (q.required && !answered[q.id] && q.atSec < limit) limit = q.atSec;
    });
    return limit;
  };

  LS.grade = function (questions, answers) {
    var score = 0;
    questions.forEach(function (q) {
      var picked = (answers[q.id] || []).slice().sort();
      var correct = q.correct.slice().sort();
      if (picked.length && JSON.stringify(picked) === JSON.stringify(correct)) score += 1;
    });
    return { score: score, total: questions.length };
  };

  LS.safeUrl = function (url) {
    try {
      var u = new URL(url);
      return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
    } catch (e) {
      return null;
    }
  };

  LS.clock = function (sec) {
    var s = Math.max(0, Math.floor(sec));
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  };

  root.LS = LS;
  if (typeof document === "undefined" || !root.LS_LESSON) return;

  /* ---------------------------------------------------------------- SCORM 1.2 */

  function findApi(win) {
    var tries = 0;
    while (win && tries < 10) {
      if (win.API) return win.API;
      if (!win.parent || win.parent === win) break;
      win = win.parent;
      tries += 1;
    }
    return null;
  }
  var api = findApi(root) || (root.opener ? findApi(root.opener) : null);
  var lms = {
    on: false,
    get: function (k) { return api && lms.on ? String(api.LMSGetValue(k) || "") : ""; },
    set: function (k, v) { if (api && lms.on) api.LMSSetValue(k, String(v)); },
    commit: function () { if (api && lms.on) api.LMSCommit(""); },
  };
  if (api) lms.on = String(api.LMSInitialize("")) === "true";

  var lesson = root.LS_LESSON;
  var state = { c: 0, t: {}, r: {}, done: {} };
  try {
    var saved = lms.get("cmi.suspend_data");
    if (saved) {
      var parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") {
        state.c = Number(parsed.c) || 0;
        state.t = parsed.t || {};
        state.r = parsed.r || {};
        state.done = parsed.done || {};
      }
    }
  } catch (e) { /* start fresh */ }
  if (lms.get("cmi.core.lesson_status") === "not attempted") lms.set("cmi.core.lesson_status", "incomplete");

  function allQuizzes() {
    var out = [];
    lesson.concepts.forEach(function (c) {
      if (c.video) c.video.quizzes.forEach(function (q) { out.push({ id: q.id, total: q.questions.length }); });
      if (c.quiz) out.push({ id: c.id, total: c.quiz.questions.length });
    });
    return out;
  }

  function report() {
    var quizzes = allQuizzes();
    var total = 0, score = 0, answered = 0;
    quizzes.forEach(function (q) {
      total += q.total;
      if (state.r[q.id]) { score += state.r[q.id][0]; answered += 1; }
    });
    var percent = total ? Math.round((score / total) * 100) : 100;
    var seen = lesson.concepts.every(function (c) { return !c.video || state.done[c.id]; });
    var finished = seen && answered === quizzes.length;
    if (total) {
      lms.set("cmi.core.score.raw", percent);
      lms.set("cmi.core.score.min", 0);
      lms.set("cmi.core.score.max", 100);
    }
    var status = "incomplete";
    if (finished) {
      status = lesson.masteryScore == null || !total ? "completed" : percent >= lesson.masteryScore ? "passed" : "failed";
    }
    lms.set("cmi.core.lesson_status", status);
    var data = JSON.stringify(state);
    if (data.length <= 4096) lms.set("cmi.suspend_data", data);
    lms.set("cmi.core.lesson_location", String(state.c));
    lms.set("cmi.core.exit", finished ? "" : "suspend");
    lms.commit();
    scoreEl.textContent = total ? "Score " + percent + "%" : "";
  }

  var finishedOnce = false;
  function finish() {
    if (finishedOnce) return;
    finishedOnce = true;
    report();
    if (api && lms.on) api.LMSFinish("");
  }
  root.addEventListener("beforeunload", finish);
  root.addEventListener("pagehide", finish);

  /* ---------------------------------------------------------------- DOM helpers */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function btn(text, cls, onClick) {
    var b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  var app = document.getElementById("app");
  var header = el("header", "top");
  var titleEl = el("h1", "title", lesson.title);
  titleEl.setAttribute("dir", "auto");
  var badge = el("span", "badge " + (lesson.contentSource === "human-supervised" ? "human" : "ai"), lesson.badgeAr);
  badge.setAttribute("title", lesson.badgeEn);
  badge.setAttribute("dir", "rtl");
  var scoreEl = el("span", "score");
  header.appendChild(titleEl);
  header.appendChild(badge);
  header.appendChild(scoreEl);
  var nav = el("nav", "concepts");
  nav.setAttribute("aria-label", "Concepts");
  var main = el("main", "body");
  app.appendChild(header);
  app.appendChild(nav);
  app.appendChild(main);

  var timer = null;
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function renderNav() {
    nav.textContent = "";
    lesson.concepts.forEach(function (c, i) {
      var b = btn((i + 1) + ". " + c.title, i === state.c ? "nav active" : "nav", function () { show(i); });
      b.setAttribute("dir", "auto");
      if (i === state.c) b.setAttribute("aria-current", "true");
      nav.appendChild(b);
    });
  }

  function renderQuestions(container, questions, key, onDone) {
    var answers = {};
    questions.forEach(function (q, qi) {
      var fs = el("fieldset", "question");
      fs.setAttribute("dir", "auto");
      fs.appendChild(el("legend", "", (qi + 1) + ". " + q.prompt));
      fs.appendChild(el("p", "hint", q.multi ? "Choose all that apply." : "Choose one."));
      q.options.forEach(function (o) {
        var label = el("label", "option");
        var input = document.createElement("input");
        input.type = q.multi ? "checkbox" : "radio";
        input.name = key + "-" + q.id;
        input.addEventListener("change", function () {
          var cur = answers[q.id] || [];
          if (!q.multi) cur = [o.id];
          else if (input.checked) cur = cur.concat([o.id]);
          else cur = cur.filter(function (x) { return x !== o.id; });
          answers[q.id] = cur;
        });
        label.appendChild(input);
        label.appendChild(document.createTextNode(" " + o.text));
        var expl = el("span", "explain");
        expl.setAttribute("data-option", o.id);
        label.appendChild(expl);
        fs.appendChild(label);
      });
      container.appendChild(fs);
    });
    var status = el("p", "status");
    status.setAttribute("role", "status");
    container.appendChild(btn("Check answers", "primary", function () {
      var g = LS.grade(questions, answers);
      questions.forEach(function (q) {
        q.options.forEach(function (o) {
          var picked = (answers[q.id] || []).indexOf(o.id) !== -1;
          var correct = q.correct.indexOf(o.id) !== -1;
          var spans = container.querySelectorAll(".explain");
          for (var i = 0; i < spans.length; i++) {
            if (spans[i].getAttribute("data-option") === o.id) {
              spans[i].textContent = (picked || correct) && o.explanation ? (correct ? " Correct: " : " Not quite: ") + o.explanation : "";
              spans[i].className = "explain " + (correct ? "ok" : "bad");
            }
          }
        });
      });
      status.textContent = "Score: " + g.score + "/" + g.total;
      onDone(g);
    }));
    container.appendChild(status);
  }

  function renderReading(c) {
    if (!c.reading) return;
    var r = el("div", "reading");
    r.setAttribute("dir", "auto");
    c.reading.split(/\n{2,}/).forEach(function (p) {
      var clean = p.replace(/^#{1,4}\s+/gm, "").replace(/\*\*/g, "").replace(/^\s*[-*]\s+/gm, "• ");
      r.appendChild(el("p", "", clean));
    });
    main.appendChild(r);
  }

  function renderVideo(c) {
    var v = c.video;
    var answered = {};
    v.quizzes.forEach(function (q) { if (state.r[q.id]) answered[q.id] = true; });
    var t = Math.min(Number(state.t[c.id]) || 0, LS.seekLimit(v.quizzes, v.durationSec, answered));
    var playing = false;

    var stage = el("div", "stage");
    stage.setAttribute("role", "region");
    stage.setAttribute("aria-label", "Video");
    var caption = el("p", "caption");
    caption.setAttribute("dir", "rtl");
    caption.setAttribute("aria-live", "polite");
    var hotLayer = el("div", "hotspots");
    var overlay = el("div", "overlay");
    overlay.hidden = true;
    stage.appendChild(caption);
    stage.appendChild(hotLayer);
    stage.appendChild(overlay);
    main.appendChild(stage);

    var controls = el("div", "controls");
    var play = btn("Play", "primary", function () { playing ? pause() : start(); });
    var range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = String(v.durationSec);
    range.step = "0.25";
    range.setAttribute("aria-label", "Playback position");
    var clockEl = el("span", "clock");
    controls.appendChild(play);
    controls.appendChild(range);
    controls.appendChild(clockEl);
    main.appendChild(controls);

    var side = el("div", "side");
    if (v.chapters.length) {
      side.appendChild(el("h2", "", "Chapters"));
      var toc = el("ol", "toc");
      v.chapters.slice().sort(function (a, b) { return a.atSec - b.atSec; }).forEach(function (ch) {
        var li = el("li");
        var b = btn(LS.clock(ch.atSec) + "  " + ch.title, "link", function () { seek(ch.atSec); });
        b.setAttribute("dir", "auto");
        li.appendChild(b);
        toc.appendChild(li);
      });
      side.appendChild(toc);
    }
    side.appendChild(el("h2", "", "Transcript"));
    var search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search the transcript";
    search.setAttribute("aria-label", "Search the transcript");
    search.setAttribute("dir", "auto");
    side.appendChild(search);
    var list = el("ol", "transcript");
    side.appendChild(list);
    main.appendChild(side);

    function renderTranscript() {
      var ids = search.value.trim() ? LS.search(v.segments, search.value) : v.segments.map(function (s) { return s.id; });
      list.textContent = "";
      v.segments.forEach(function (s) {
        if (ids.indexOf(s.id) === -1) return;
        var li = el("li");
        var b = btn(LS.clock(s.startSec) + "  " + s.text, "link seg", function () { seek(s.startSec); });
        b.setAttribute("dir", "rtl");
        b.setAttribute("data-seg", s.id);
        li.appendChild(b);
        list.appendChild(li);
      });
      if (!list.children.length) list.appendChild(el("li", "hint", "No match."));
    }
    search.addEventListener("input", renderTranscript);
    renderTranscript();

    function draw() {
      var seg = null;
      v.segments.forEach(function (s) { if (t >= s.startSec && t < s.endSec) seg = s; });
      caption.textContent = seg ? seg.text : "";
      state.t[c.id] = t;
      range.value = String(t);
      clockEl.textContent = LS.clock(t) + " / " + LS.clock(v.durationSec);
      play.textContent = playing ? "Pause" : "Play";
      var segButtons = list.querySelectorAll(".seg");
      for (var i = 0; i < segButtons.length; i++) {
        var on = seg && segButtons[i].getAttribute("data-seg") === seg.id;
        segButtons[i].className = on ? "link seg active" : "link seg";
      }
      hotLayer.textContent = "";
      v.hotspots.forEach(function (h) {
        if (!(t >= h.startSec && t < h.endSec)) return;
        var b = btn(h.label, "hotspot", function () { useHotspot(h); });
        b.style.left = h.x * 100 + "%";
        b.style.top = h.y * 100 + "%";
        b.style.width = h.w * 100 + "%";
        b.style.height = h.h * 100 + "%";
        b.setAttribute("dir", "auto");
        hotLayer.appendChild(b);
      });
    }

    function useHotspot(h) {
      if (h.action.kind === "link") {
        var url = LS.safeUrl(h.action.url);
        if (url) root.open(url, "_blank", "noopener");
        return;
      }
      if (h.action.kind === "chapter") {
        var ch = v.chapters.filter(function (x) { return x.id === h.action.chapterId; })[0];
        if (ch) seek(ch.atSec);
        return;
      }
      seek(h.action.toSec);
      start();
    }

    function seek(to) {
      var limit = LS.seekLimit(v.quizzes, v.durationSec, answered);
      var next = Math.max(0, Math.min(to, limit));
      var stopId = LS.stopAt(v.quizzes, t, next, answered);
      t = next;
      draw();
      if (stopId) ask(stopId);
    }

    function pause() { playing = false; stopTimer(); state.t[c.id] = t; report(); draw(); }

    function start() {
      if (!overlay.hidden) return;
      if (t >= v.durationSec) t = 0;
      playing = true;
      stopTimer();
      timer = setInterval(function () {
        var prev = t;
        var next = Math.min(v.durationSec, t + 0.25);
        var stopId = LS.stopAt(v.quizzes, prev, next, answered);
        t = next;
        var pausing = v.hotspots.filter(function (h) { return h.pause && prev < h.startSec && next >= h.startSec; }).length > 0;
        if (stopId) { pause(); ask(stopId); return; }
        if (pausing) { pause(); return; }
        if (t >= v.durationSec) { state.done[c.id] = 1; pause(); return; }
        draw();
      }, 250);
      draw();
    }

    function ask(id) {
      var q = v.quizzes.filter(function (x) { return x.id === id; })[0];
      if (!q) return;
      playing = false;
      stopTimer();
      overlay.textContent = "";
      overlay.hidden = false;
      var box = el("div", "quiz");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", q.title);
      box.appendChild(el("h2", "", q.title));
      renderQuestions(box, q.questions, q.id, function (g) {
        answered[q.id] = true;
        state.r[q.id] = [g.score, g.total];
        report();
        if (!box.querySelector(".continue")) {
          box.appendChild(btn("Continue the video", "primary continue", function () {
            overlay.hidden = true;
            start();
          }));
        }
      });
      if (!q.required) box.appendChild(btn("Skip", "link", function () { answered[q.id] = true; overlay.hidden = true; start(); }));
      overlay.appendChild(box);
      draw();
    }

    range.addEventListener("input", function () { seek(Number(range.value)); });
    draw();
    if (t === 0) {
      var first = LS.stopAt(v.quizzes, 0, 0.25, answered);
      if (first && v.quizzes.filter(function (q) { return q.id === first && q.atSec === 0; }).length) ask(first);
    }
  }

  function show(i) {
    stopTimer();
    state.c = Math.max(0, Math.min(i, lesson.concepts.length - 1));
    renderNav();
    main.textContent = "";
    var c = lesson.concepts[state.c];
    var h = el("h2", "concept-title", c.title);
    h.setAttribute("dir", "auto");
    main.appendChild(h);
    if (c.video) renderVideo(c);
    if (c.quiz) {
      var box = el("div", "quiz inline");
      renderQuestions(box, c.quiz.questions, c.id, function (g) { state.r[c.id] = [g.score, g.total]; report(); });
      main.appendChild(box);
    }
    renderReading(c);
    var pager = el("div", "pager");
    if (state.c > 0) pager.appendChild(btn("Previous", "link", function () { show(state.c - 1); }));
    if (state.c < lesson.concepts.length - 1) pager.appendChild(btn("Next", "primary", function () { show(state.c + 1); }));
    main.appendChild(pager);
    report();
  }

  show(state.c);
})(typeof window !== "undefined" ? window : globalThis);
`;
