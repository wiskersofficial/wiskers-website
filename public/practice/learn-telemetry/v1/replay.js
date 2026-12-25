/* wiskers learning replay: rebuilds a session from its telemetry rows alone, by driving the real page.
 *
 * Two halves in one file.
 *   view(v, h)  runs in the normal app (the Replay tab): the session list, the player chrome, the annotation feed.
 *   boot(app)   runs inside the iframe the player opens (?replay=<session>&at=<ms>): it replays the recorded actions
 *               into a clean copy of the app (nothing is saved, nothing is recorded), moves the words by the recorded
 *               reading positions, draws the pointer, and describes each action in a caption.
 * No screen recording exists anywhere: the picture is the app itself re-executing what the reader did.
 */
(function () {
  "use strict";
  var T = WKT.T, TN = {}; Object.keys(T).forEach(function (k) { TN[T[k]] = k; });
  var WHYT = { 1: "moved to another step", 2: "closed the section", 3: "closed the example", 4: "switched tab", 5: "went idle", 6: "left the page", 7: "closed the tab", 8: "skipped ahead", 9: "pressed pause" };
  var SCHEMES = ["Night", "Paper", "Seaweed"];
  var QUIET = { 4: 1, 16: 1, 19: 1, 32: 1, 33: 1, 34: 1 };           // rows that carry no action of their own
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var mmss = function (ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); };

  /* ------------------------------------------------------------------ captions */
  function describe(r, app) {
    var p = String(r.key).split("|"), id = p[0], sec = p[1], rung = p[2], C = app.C, c = C[id] && C[id].c, title = c ? c.title : id;
    var q = function (t) { return "\u201c" + t + "\u201d"; };
    var head = function () { return c ? q(app.secHead(id, sec)) : "a section"; };
    switch (r.type) {
      case T.nav: var k = r.key, parts = k.split("/"); if (k === "home") return "Opened Up next"; if (parts[0] === "c") return C[parts[1]] ? "Opened " + q(C[parts[1]].c.title) : "Opened a page"; if (parts[0] === "shelf") return "Opened the " + parts[1] + " shelf"; return ({ log: "Opened the Dashboard", glossary: "Opened the Glossary", review: "Opened Review", replay: "Opened Replay" })[parts[0]] || null;
      case T.sec_open: return "Opened " + head();
      case T.sec_close: return null;
      case T.rung: return r.a ? "Opened step " + q(app.rungLabel(id, sec, rung)) : null;
      case T.part: return (r.a ? "Tapped " : "Closed ") + q(app.partLabel(id, sec, +rung.slice(1))) + " in the formula";
      case T.more: return "Asked what a word in it means";
      case T.ex_open: if (sec === "note") return "Read the note on how we use this"; if (sec === "rail") return "Opened a side panel";
        if (sec === "map") return rung === "path" ? "Showed the path through the page" : "Opened why it helps and how to use it";
        return "Opened the example" + (r.b ? " after reading " + r.a + " of " + r.b + " words" : "");
      case T.ex_close: if (sec === "rail") return "Closed a side panel";
        if (sec === "map") return rung === "path" ? "Hid the path" : "Closed why it helps";
        return "Closed the example at word " + r.a + " of " + r.b;
      case T.deeper: return "Went deeper, leaving the text at word " + r.a + (r.c ? " and the example at word " + r.b : "");
      case T.replay: return "Replayed this passage";
      case T.skip: return "Skipped ahead from word " + r.a + " of " + r.b;
      case T.done: return "Finished the passage";
      case T.pause: return r.c === 1 || r.c === 2 ? null : "Stopped at word " + r.a + " of " + r.b + " (" + (WHYT[r.c] || "paused") + ")";
      case T.resume: return r.c ? "Started reading" : null;
      case T.queue: return "Queued another piece of the formula";
      case T.voice: return "Voice " + (r.a ? "on" : "off");
      case T.speed: return "Reading speed " + r.a;
      case T.scheme: return "Switched to the " + SCHEMES[r.a] + " look";
      case T.track: return "Reading times " + (r.a ? "shown" : "hidden");
      case T.term: return "Looked up " + q(String(r.key).slice(5));
      case T.ext_copy: return "Copied a study prompt for their own AI chat";
      case T.ext_back: return "Brought the chat back";
      case T.ext_reset: return "Reset the topic";
      case T.check: if (rung && rung.charAt(0) === "q") return "Answered a quiz question, " + (r.b ? "right" : "missed");
        return "Answered the check: " + "ABC"[r.a] + (r.b >= 0 ? ", " + ["guessing", "thinking so", "sure"][r.b] : "") + ", " + (r.c ? "right" : "missed");
      case T.search: return "Searched for " + q(String(r.key).slice(2));
      case T.select: return "Selected " + r.a + " characters of text";
      case T.focus: return r.a ? "Came back to the window" : "Left the window";
    }
    return null;
  }

  /* ------------------------------------------------------------------ driver, inside the iframe */
  function boot(app) {
    var qs = new URLSearchParams(location.search), sid = qs.get("replay"), at = +qs.get("at") || 0;
    app.secHead = function (id, k) { var s = app.C[id] && app.C[id].secs[k]; return s ? app.plain(s.head) : /^quiz\d/.test(k) ? "the quiz" : k; };
    function walk(id, k, path) { var s = app.C[id] && app.C[id].secs[k], rs = s && s.rungs, r = null; path.split(".").forEach(function (i) { r = rs && rs[+i]; rs = r && r.rungs; }); return r; }
    app.rungLabel = function (id, k, path) { var r = walk(id, k, path); return r ? app.plain(r.label) : "next step"; };
    app.partLabel = function (id, k, i) { var s = app.C[id] && app.C[id].secs[k]; return s && s.unpack && s.unpack.parts[i] ? s.unpack.parts[i].t : "a part"; };
    WKT.ready.then(function () { return WKT.rowsOf(sid); }).then(function (d) { if (!d.rows.length) { post({ kind: "empty" }); return; } new Player(app, d.rows, d.before, at).start(); });
  }
  function post(m) { m.wk = 1; try { parent.postMessage(m, location.origin); } catch (e) {} }

  function Player(app, rows, before, at) {
    this.app = app; this.rows = rows; this.t0 = rows[0].t; this.dur = rows[rows.length - 1].t - this.t0; this.at = at; this.rate = 1; this.playing = false; this.t = 0; this.i = 0;
    var self = this; rows.forEach(function (r) { r.rt = r.t - self.t0; });
    this.cap = null; this.cur = null; this.kf = {}; this.last = {};
    // what was already read before this session starts: words stay visible exactly as the reader found them
    this.pre = {}; before.forEach(function (r) { var k = r.key; if (r.type === T.trace || r.type === T.pause) self.pre[k] = Math.max(self.pre[k] || 0, r.a || 0); else if (r.type === T.done) self.pre[k] = Math.max(self.pre[k] || 0, r.a || 0); else if (r.type === T.skip) self.pre[k] = Math.max(self.pre[k] || 0, r.b || 0); });
    // reading positions over time, per block
    rows.forEach(function (r) { var k = r.key, K = self.kf; if (r.type === T.trace || r.type === T.pause || r.type === T.resume) (K[k] = K[k] || []).push([r.rt, r.a || 0, 0]); else if (r.type === T.done) (K[k] = K[k] || []).push([r.rt, r.a || 0, 0]); else if (r.type === T.skip) { (K[k] = K[k] || []).push([r.rt, r.a || 0, 0], [r.rt + 1, r.b || r.a || 0, 0]); } else if (r.type === T.replay) (K[k] = K[k] || []).push([r.rt, 0, 1]); });
    var fixHl = {}; Object.keys(this.kf).forEach(function (k) { var hl = 0; self.kf[k].forEach(function (f) { if (f[2] === 1) hl = 1; else f[2] = hl; if (f[2] === 0) hl = 0; }); });
    // captions for the whole session, handed to the player chrome once
    this.ann = []; rows.forEach(function (r) { var t = describe(r, app); if (t) self.ann.push({ t: r.rt, text: t, type: r.type }); });
    this.vp = rows.filter(function (r) { return r.type === T.vp; })[0];
  }
  Player.prototype.start = function () {
    var self = this, app = this.app;
    var st = document.createElement("style"); st.textContent = "#wkcur{position:fixed;left:0;top:0;width:22px;height:22px;margin:-4px 0 0 -4px;z-index:99999;pointer-events:none;transition:transform .25s linear;opacity:0}#wkcur.on{opacity:1}#wkcur::before{content:'';position:absolute;inset:0;background:#fff;clip-path:polygon(0 0,0 85%,24% 66%,40% 100%,56% 92%,40% 60%,72% 60%);filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}#wkrip{position:fixed;z-index:99998;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;border:2px solid #f0a3a0;pointer-events:none;opacity:0}#wkrip.go{animation:wkr .6s ease-out}@keyframes wkr{from{opacity:.9;transform:scale(.6)}to{opacity:0;transform:scale(3.2)}}#wkcap{position:fixed;left:50%;bottom:22px;transform:translate(-50%,12px);z-index:99999;max-width:min(560px,86vw);padding:10px 18px;border-radius:14px;background:rgba(9,21,64,.92);color:#f3f0e9;font:600 14px/1.35 Inter,system-ui,sans-serif;box-shadow:0 12px 30px -10px rgba(0,0,0,.6),inset 0 0 0 1px rgba(255,255,255,.16);opacity:0;transition:opacity .25s,transform .25s;pointer-events:none}#wkcap.on{opacity:1;transform:translate(-50%,0)}html.wkreplay *{caret-color:transparent}";
    document.head.appendChild(st); document.documentElement.classList.add("wkreplay");
    this.cur = document.createElement("div"); this.cur.id = "wkcur"; this.rip = document.createElement("div"); this.rip.id = "wkrip"; this.cap = document.createElement("div"); this.cap.id = "wkcap";
    document.body.appendChild(this.cur); document.body.appendChild(this.rip); document.body.appendChild(this.cap);
    var set = this.rows.filter(function (r) { return r.type === T.set; })[0];
    if (set) { var sw = ["night", "paper", "seaweed"][set.c]; var b = $('#switch button[data-v="' + sw + '"]'); if (b && b.getAttribute("aria-pressed") !== "true") b.click(); }
    post({ kind: "ready", dur: this.dur, ann: this.ann, at: this.at, vp: this.vp ? [this.vp.a, this.vp.b] : null, sid: this.rows[0].t });
    window.addEventListener("message", function (e) { if (e.origin !== location.origin || !e.data || !e.data.wk) return; var m = e.data; if (m.cmd === "play") { self.playing = true; self.stamp = performance.now(); } else if (m.cmd === "pause") self.playing = false; else if (m.cmd === "rate") self.rate = m.v; else if (m.cmd === "quiet") self.quiet = !!m.v; });
    window.__wkPlayer = self;
    (async function () {
      try { await sleep(250); await self.seekTo(self.at); } catch (e) { post({ kind: "error", msg: String(e && e.stack || e) }); } self.playing = true; self.stamp = performance.now(); post({ kind: "state", playing: true });
      var lastPost = 0;
      setInterval(function () {
        var now = performance.now();
        if (self.playing) { var dt = (now - self.stamp) * self.rate; self.stamp = now; self.t += dt; self.advance(); if (self.t >= self.dur + 400) { self.playing = false; post({ kind: "ended" }); } }
        else self.stamp = now;
        self.words(); if (now - lastPost > 200) { lastPost = now; post({ kind: "time", t: self.t }); }
      }, 33);
    })();
  };
  /** jump: apply everything up to t at once (no captions), then carry on from there */
  Player.prototype.seekTo = async function (t) {
    this.t = t; this.i = 0; var last = {}, n = 0;
    while (this.i < this.rows.length && this.rows[this.i].rt <= t) { var r = this.rows[this.i++]; if (r.type === T.ptr || r.type === T.click) { last[r.type] = r; continue; } if (r.type === T.scroll) { last.scroll = r; continue; } await this.act(r, true); if (++n % 6 === 0) await sleep(0); }
    if (last.scroll) await this.act(last.scroll, true); if (last[T.ptr]) this.act(last[T.ptr], true);
    await sleep(60); this.words(true);
  };
  Player.prototype.advance = function () {
    var next = this.rows[this.i];
    if (this.quiet && next && next.rt - this.t > 4000 && !QUIET[next.type]) { var nextAct = this.i; while (nextAct < this.rows.length && QUIET[this.rows[nextAct].type]) nextAct++; if (nextAct < this.rows.length && this.rows[nextAct].rt - this.t > 4000) this.t = this.rows[nextAct].rt - 900; }
    while (this.i < this.rows.length && this.rows[this.i].rt <= this.t) { var r = this.rows[this.i++]; this.act(r, false); }
  };
  Player.prototype.caption = function (text) { var c = this.cap; c.textContent = text; c.classList.add("on"); clearTimeout(this._ct); this._ct = setTimeout(function () { c.classList.remove("on"); }, Math.max(1800, 1000 + text.length * 38)); };
  /** words follow the recorded reading positions */
  Player.prototype.words = function (force) {
    var app = this.app, t = this.t, kf = this.kf, pre = this.pre, self = this;
    app.sp().forEach(function (c) {
      var k = c.key, f = kf[k], pos = null, hl = false, quiet = false;
      if (f && f.length && t >= f[0][0]) { var j = 0; while (j + 1 < f.length && f[j + 1][0] <= t) j++; var a = f[j], b = f[j + 1]; hl = !!a[2]; pos = a[1]; if (b && b[0] > a[0] && b[1] > a[1] && !(b[2] && !a[2])) pos = Math.round(a[1] + (b[1] - a[1]) * Math.min(1, (t - a[0]) / (b[0] - a[0]))); }
      else if (pre[k] != null && pre[k] > 0) { pos = pre[k]; hl = false; quiet = true; }
      if (pos == null) return; pos = Math.min(pos, c.len); var key = pos + (hl ? "h" : "") + (quiet ? "q" : "");
      if (force || self.last[k] !== key) { self.last[k] = key; c.rp(pos, hl, quiet); }
    });
  };
  /** one recorded action, performed on the real page */
  Player.prototype.act = async function (r, fast) {
    var app = this.app, p = String(r.key).split("|"), K = String(r.key);
    if (!fast) { var text = describe(r, app); if (text) { this.caption(text); } }
    var box = function () { return document.querySelector('.sec[data-k="' + p[1] + '"]'); };
    try {
      switch (r.type) {
        case T.nav: { var h = "#/" + (K === "home" ? "" : K); if (location.hash !== h) { location.hash = h; await sleep(fast ? 40 : 70); } break; }
        case T.sec_open: { var b = box(); if (b && !b.classList.contains("open")) b.querySelector(".shd").click();
          // sessions recorded before boxes opened folded showed the first step straight away
          var sk = p[0] + "|" + p[1] + "|"; if (b && this.kf[sk + "0"] && !this.kf[sk + "i"]) { var r0 = b.querySelector('.rung[data-rk="0"]'); if (r0) r0.classList.add("open"); } break; }
        case T.sec_close: { var b2 = box(); if (b2 && b2.classList.contains("open")) b2.querySelector(".shd").click(); break; }
        case T.rung: { var bx = box(), rg = bx && bx.querySelector('.rung[data-rk="' + p[2] + '"]'); if (rg && rg.classList.contains("open") !== !!r.a) rg.querySelector(":scope > button.rh").click(); break; }
        case T.part: { var bt = box() && box().querySelector('.fm button[data-p="' + p[2].slice(1) + '"]'); if (bt && (bt.getAttribute("aria-pressed") === "true") !== !!r.a) bt.click(); break; }
        case T.more: { var pb = box() && box().querySelector('.un [data-p="' + p[2].slice(1, p[2].indexOf(":") < 0 ? undefined : p[2].indexOf(":")) + '"] .sub'); if (pb) pb.click(); break; }
        case T.ex_open: case T.ex_close: { var ex = document.querySelector('[data-xk="' + K + '"]'); if (ex && ex.classList.contains("open") !== (r.type === T.ex_open)) ex.querySelector(".exh, .mh").click(); break; }
        case T.replay: { var sp = app.sp().filter(function (c) { return c.key === K; })[0]; if (sp) { delete this.last[K]; } break; }
        case T.voice: { var vt = $("#voicetoggle"); if (vt && (vt.getAttribute("aria-checked") === "true") !== !!r.a) vt.click(); break; }
        case T.speed: { var sb = $('#speed button[data-s="' + Math.min(r.a, 5) + '"]'); if (sb) { if (r.a === 6) sb.dispatchEvent(new MouseEvent("dblclick")); else sb.click(); } break; }
        case T.scheme: { var sc = $('#switch button[data-v="' + ["night", "paper", "seaweed"][r.a] + '"]'); if (sc) sc.click(); break; }
        case T.track: { var tg = $("#tracktoggle"); if (tg && (tg.getAttribute("aria-checked") === "true") !== !!r.a) tg.click(); break; }
        case T.term: { var name = K.slice(5), tb = [].slice.call(document.querySelectorAll(".term")).filter(function (x) { return x.dataset.term === name; })[0]; if (tb) { tb.click(); await sleep(fast ? 10 : 30); } break; }
        case T.termx: app.hidePop(); break;
        case T.check: { if (p[2] && p[2].charAt(0) === "q") { var qk = p[1] + "|" + p[2].slice(1); var qz = [].filter.call(document.querySelectorAll(".qz"), function (z) { return (" " + z.dataset.items + " ").indexOf(" " + qk + " ") >= 0; })[0]; if (qz && qz._play) qz._play(qk, r.b); break; } var cc = $("#checkcard"); if (cc) { var cb = cc.querySelectorAll(".conf button")[r.b]; if (cb) cb.click(); var ob = cc.querySelector('.opt[data-i="' + r.a + '"]'); if (ob) { ob.click(); var sb = cc.querySelector(".submit"); if (sb) sb.click(); } } break; }
        case T.scroll: { var vw = $("#view"); if (vw) vw.scrollTo({ top: r.a, behavior: fast ? "auto" : "smooth" }); break; }
        case T.search: { var qi = $("#q"); if (qi) { qi.value = K.slice(2); qi.dispatchEvent(new Event("input", { bubbles: true })); } break; }
        case T.ptr: { this.cur.classList.add("on"); this.cur.style.transform = "translate(" + r.a + "px," + r.b + "px)"; break; }
        case T.click: { this.cur.classList.add("on"); this.cur.style.transform = "translate(" + r.a + "px," + r.b + "px)"; if (!fast) { var rp = this.rip; rp.style.left = r.a + "px"; rp.style.top = r.b + "px"; rp.classList.remove("go"); void rp.offsetWidth; rp.classList.add("go"); } break; }
      }
    } catch (e) {}
  };

  /* ------------------------------------------------------------------ the Replay tab, in the normal app */
  var CSS = ".rp-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}.rp-card{text-decoration:none;color:inherit;display:block}.rp-t{margin:2px 0 6px;font-weight:600}.rp-m{margin:0;color:var(--muted);font-size:13px}.rp-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px;align-items:start}.rp-stage{position:relative;border-radius:16px;overflow:hidden;background:var(--sheet);box-shadow:inset 0 0 0 1px var(--sheet-edge);height:var(--rh,520px)}.rp-stage iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0}.rp-bar{display:flex;align-items:center;gap:12px;margin-top:12px}.rp-bar button{height:36px;min-width:36px;padding:0 12px;border:0;border-radius:10px;background:var(--sheet);color:var(--ink);font:600 13px var(--body);cursor:pointer;box-shadow:inset 0 0 0 1px var(--sheet-edge)}.rp-bar button[aria-pressed=true]{background:var(--hi);color:var(--on-hi)}.rp-scrub{flex:1;position:relative;height:36px;cursor:pointer}.rp-scrub i{position:absolute;left:0;right:0;top:16px;height:4px;border-radius:2px;background:var(--line)}.rp-scrub b{position:absolute;left:0;top:16px;height:4px;border-radius:2px;background:var(--hi)}.rp-scrub u{position:absolute;top:9px;width:2px;height:18px;background:var(--faint);opacity:.45}.rp-time{font:600 13px var(--body);color:var(--muted);min-width:84px;text-align:right}.rp-feed{max-height:var(--rh,520px);overflow:auto;display:grid;gap:4px;align-content:start;padding-right:4px}.rp-feed a{display:grid;grid-template-columns:42px 1fr;gap:8px;padding:7px 10px;border-radius:10px;color:var(--muted);text-decoration:none;font-size:13px;line-height:1.4;cursor:pointer}.rp-feed a em{font-style:normal;color:var(--faint);font-variant-numeric:tabular-nums}.rp-feed a.on{background:var(--sheet);color:var(--ink);box-shadow:inset 0 0 0 1px var(--sheet-edge)}.rp-feed a.past{color:var(--ink)}@media(max-width:1000px){.rp-grid{grid-template-columns:1fr}}";
  function injectCss() { if (document.getElementById("wkrp-css")) return; var st = document.createElement("style"); st.id = "wkrp-css"; st.textContent = CSS; document.head.appendChild(st); }
  function view(v, h) {
    injectCss();
    var el = h.el, esc = h.esc, wrap = el("div", "wrap"); v.appendChild(wrap);
    wrap.appendChild(el("h1", "", "Replay")); wrap.appendChild(el("p", "sub", "Watch a session rebuilt from what was recorded: every action, in order, with a note on what the reader did. No screen recording is kept; the page replays itself."));
    var body = el("div"); wrap.appendChild(body);
    if (h.sid) return player(body, h);
    WKT.ready.then(function () { return WKT.sessions(); }).then(function (list) {
      if (!list.length) { body.appendChild(el("p", "empty", "No sessions recorded yet. Read something, then come back.")); return; }
      var g = el("div", "rp-list"); body.appendChild(g);
      list.forEach(function (s) {
        var when = new Date(s.start), dur = s.end - s.start, titles = s.concepts.map(function (id) { return h.C[id] ? h.C[id].c.title : id; }).slice(0, 3).join(", ");
        var c = el("a", "card rp-card", '<h3>' + when.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " \u00b7 " + when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) + '</h3><p class="rp-t">' + esc(titles || "Browsing") + '</p><p class="rp-m">' + mmss(dur) + " long \u00b7 " + s.acts + " actions</p>"); c.href = "#/replay/" + s.sid; g.appendChild(c);
      });
    });
  }
  function player(body, h) {
    var el = h.el, esc = h.esc;
    body.appendChild(el("p", "sub", '<a href="#/replay">\u2190 All sessions</a>'));
    var grid = el("div", "rp-grid"), left = el("div"), right = el("div", "rp-feed"); body.appendChild(grid); grid.appendChild(left); grid.appendChild(right);
    var stage = el("div", "rp-stage"); left.appendChild(stage); var msg = el("p", "empty", "Rebuilding the session\u2026"); stage.appendChild(msg);
    var bar = el("div", "rp-bar"); left.appendChild(bar);
    var pp = el("button", "", "Pause"), rates = [1, 2, 4, 8].map(function (x) { var b = el("button", "", x + "\u00d7"); b.setAttribute("aria-pressed", x === 1 ? "true" : "false"); return b; }), qt = el("button", "", "Skip quiet"), scrub = el("div", "rp-scrub", "<i></i><b></b>"), tm = el("span", "rp-time", "0:00");
    [pp].concat(rates).concat([qt, scrub, tm]).forEach(function (x) { bar.appendChild(x); });
    var state = { dur: 0, t: 0, ann: [], at: 0, playing: false, vp: [1280, 800] }, frame = null;
    function load(at) {
      stage.querySelectorAll("iframe").forEach(function (f) { f.remove(); }); frame = document.createElement("iframe"); frame.title = "Replay of the session"; stage.appendChild(frame); fit();
      frame.src = "/practice/learn-telemetry/v1/?replay=" + encodeURIComponent(h.sid) + "&at=" + Math.round(at) + "#/";
    }
    function fit() { if (!frame) return; var W = state.vp[0], H = state.vp[1], avail = stage.clientWidth || 800, sc = Math.min(1, avail / W); frame.style.width = W + "px"; frame.style.height = H + "px"; frame.style.transform = "scale(" + sc + ")"; stage.style.setProperty("--rh", Math.round(H * sc) + "px"); }
    window.addEventListener("resize", fit);
    var feedEls = [];
    function drawFeed() { right.innerHTML = ""; feedEls = state.ann.map(function (a) { var x = el("a", "", "<em>" + mmss(a.t) + "</em><span>" + esc(a.text) + "</span>"); x.onclick = function () { load(Math.max(0, a.t - 200)); setBtn(true); }; right.appendChild(x); return x; }); drawTicks(); }
    function drawTicks() { scrub.querySelectorAll("u").forEach(function (u) { u.remove(); }); if (!state.dur) return; var seen = {}; state.ann.forEach(function (a) { var x = Math.round(100 * a.t / state.dur); if (seen[x]) return; seen[x] = 1; var u = document.createElement("u"); u.style.left = x + "%"; scrub.appendChild(u); }); }
    function setBtn(playing) { state.playing = playing; pp.textContent = playing ? "Pause" : "Play"; }
    function progress() { var f = state.dur ? Math.min(1, state.t / state.dur) : 0; scrub.querySelector("b").style.width = f * 100 + "%"; tm.textContent = mmss(state.t) + " / " + mmss(state.dur); var cur = -1; state.ann.forEach(function (a, i) { if (a.t <= state.t) cur = i; }); feedEls.forEach(function (x, i) { x.classList.toggle("on", i === cur); x.classList.toggle("past", i < cur); }); if (cur >= 0 && feedEls[cur] && !feedEls[cur]._seen) { feedEls[cur]._seen = 1; feedEls[cur].scrollIntoView({ block: "nearest", behavior: "smooth" }); } }
    function send(m) { m.wk = 1; try { frame.contentWindow.postMessage(m, location.origin); } catch (e) {} }
    pp.onclick = function () { setBtn(!state.playing); send({ cmd: state.playing ? "play" : "pause" }); };
    rates.forEach(function (b, i) { b.onclick = function () { rates.forEach(function (x) { x.setAttribute("aria-pressed", "false"); }); b.setAttribute("aria-pressed", "true"); send({ cmd: "rate", v: [1, 2, 4, 8][i] }); }; });
    qt.onclick = function () { var on = qt.getAttribute("aria-pressed") !== "true"; qt.setAttribute("aria-pressed", String(on)); send({ cmd: "quiet", v: on }); };
    scrub.onclick = function (e) { var r = scrub.getBoundingClientRect(); load(state.dur * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); setBtn(true); };
    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin || !e.data || !e.data.wk || !frame || e.source !== frame.contentWindow) return; var m = e.data;
      if (m.kind === "ready") { state.dur = m.dur; state.ann = m.ann; if (m.vp) { state.vp = m.vp; } msg.remove(); fit(); drawFeed(); setBtn(true); }
      else if (m.kind === "time") { state.t = m.t; progress(); }
      else if (m.kind === "ended") { setBtn(false); }
      else if (m.kind === "error") { console.error("replay", m.msg); }
      else if (m.kind === "empty") { msg.textContent = "This session has no recorded rows."; stage.appendChild(msg); }
    });
    load(0);
  }

  window.WKReplay = { view: view, boot: boot, describe: describe };
})();
