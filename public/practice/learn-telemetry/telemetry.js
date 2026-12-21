/* wiskers learning telemetry: the one module that owns reading presence, block codes, the event log and per-block stats.
 *
 * Design in one paragraph. Every readable block (a paragraph, an example, a cue, a formula part) has a stable key
 * "concept|section|rung" and a 32-bit FNV-1a code of that key. Events are tiny integer rows [dt, type, code, a, b, c]
 * (dt = ms since the previous row), batched and written to IndexedDB off the reading path. Per-block counters are
 * kept as the data arrives, so the dashboard never has to replay a log. Nothing leaves the browser; the export is
 * NDJSON (line 1 = dictionary + stats, then one line per batch).
 *
 * Row types (a, b, c are small integers):
 *   1 sec_open  2 sec_close(a=active ms)  3 rung_open(a=rung index)  4 trace(a=word, b=length)
 *   5 pause(a=word, b=length, c=why)  6 resume(a=word, c=1 if first start)  7 done(a=length)  8 skip(a=from word, b=length)
 *   9 replay(a=length)  10 ex_open(a=text word, b=text length)  11 ex_close(a=ex word, b=ex length)
 *   12 deeper(a=text word, b=ex word, c=example opened)  13 queue  14 voice(a=1 on / 0 off)  15 speed(a=1..5)
 *   16 view(a=ms in view, b=% visible)  17 select(a=chars)  18 blocked(voice refused by the browser)  19 focus(a=1/0)
 * Why codes (pause): 1 rung closed, 2 section closed, 3 example closed, 4 tab hidden, 5 idle, 6 left page, 7 unload, 8 skip.
 */
(function () {
  "use strict";
  var V = 1, DBN = "wk-learn-telemetry", FLUSH_MS = 2500, BUF = "wkt-unflushed-v1", PRESENCE_MS = 300000;
  var T = { sec_open: 1, sec_close: 2, rung_open: 3, trace: 4, pause: 5, resume: 6, done: 7, skip: 8, replay: 9, ex_open: 10, ex_close: 11, deeper: 12, queue: 13, voice: 14, speed: 15, view: 16, select: 17, blocked: 18, focus: 19 };
  var TN = {}; Object.keys(T).forEach(function (k) { TN[T[k]] = k; });
  var WHY = { rung: 1, section: 2, example: 3, hidden: 4, idle: 5, left: 6, unload: 7, skip: 8 }, WN = {}; Object.keys(WHY).forEach(function (k) { WN[WHY[k]] = k; });
  var now = function () { return Math.round((performance.timeOrigin || Date.now() - performance.now()) + performance.now()); };
  var rnd = function (n) { var s = ""; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };

  /* ---- ids: device (kept), session (per load) ---- */
  var did; try { did = localStorage.getItem("wkt-did") || (localStorage.setItem("wkt-did", did = rnd(8)), did); } catch (e) { did = rnd(8); }
  var sid = rnd(6);

  /* ---- block codes ---- */
  var dict = {}, rev = {}, dictDirty = false, collisions = 0;
  function fnv(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
  function code(key) {
    if (rev[key] != null) return rev[key];
    var c = fnv(key), n = 0; while (dict[c] !== undefined && dict[c] !== key) { c = fnv(key + "#" + (++n)); collisions++; }
    dict[c] = key; rev[key] = c; dictDirty = true; return c;
  }

  /* ---- per-block stats, kept as events arrive ---- */
  var stats = {}, dirty = {};
  function st(c) { return stats[c] || (stats[c] = { o: 0, ms: 0, p: 0, n: 0, pa: 0, rs: 0, dn: 0, sk: 0, rp: 0, xo: 0, dp: 0, q: 0, vis: 0, se: 0, w: {} }); }
  function tally(type, c, a, b, cc) {
    var s = st(c); dirty[c] = 1;
    switch (type) {
      case 1: s.o++; break; case 2: s.ms += a || 0; break;
      case 4: if (a > s.p) s.p = a; if (b) s.n = b; break;
      case 5: if (a > s.p) s.p = a; if (b) s.n = b; s.pa++; s.w[cc] = (s.w[cc] || 0) + 1; break;
      case 6: s.rs++; break; case 7: s.dn++; if (a) { s.p = a; s.n = a; } break; case 8: s.sk++; break; case 9: s.rp++; break;
      case 10: s.xo++; break; case 12: s.dp++; break; case 13: s.q++; break; case 16: s.vis += a || 0; break; case 17: s.se++; break;
    }
  }

  /* ---- the log: integer rows, batched ---- */
  var rows = [], base = 0, last = 0, seq = 0, recentBuf = [], flushers = [], timer = 0;
  function ev(type, key, a, b, c) {
    try {
      var t = now(); if (!rows.length) { base = t; last = t; }
      var cd = code(key), r = [t - last, type, cd];
      if (a != null) { r.push(Math.round(a)); if (b != null) { r.push(Math.round(b)); if (c != null) r.push(Math.round(c)); } }
      rows.push(r); last = t; tally(type, cd, a, b, c);
      recentBuf.push({ t: t, type: type, key: key, a: a, b: b, c: c }); if (recentBuf.length > 400) recentBuf.shift();
      if (!timer) timer = setTimeout(flush, FLUSH_MS);
    } catch (e) {}
  }

  /* ---- IndexedDB (write-behind); a tiny localStorage mirror guards the last few seconds ---- */
  var db = null, ready;
  ready = new Promise(function (res) {
    try {
      var rq = indexedDB.open(DBN, 1);
      rq.onupgradeneeded = function () { var d = rq.result; d.createObjectStore("ev", { autoIncrement: true }); d.createObjectStore("blk"); d.createObjectStore("meta"); };
      rq.onsuccess = function () {
        db = rq.result;
        var tx = db.transaction(["blk", "meta"], "readonly"), bs = tx.objectStore("blk").getAll(), bk = tx.objectStore("blk").getAllKeys(), md = tx.objectStore("meta").get("dict");
        tx.oncomplete = function () {
          var keys = bk.result, vals = bs.result; keys.forEach(function (k, i) { var m = vals[i], s = st(k); for (var f in m) { if (f === "w") for (var w in m.w) s.w[w] = (s.w[w] || 0) + m.w[w]; else if (f === "p" || f === "n") s[f] = Math.max(s[f], m[f]); else s[f] += m[f]; } });
          var d = md.result || {}; for (var c in d) if (dict[c] === undefined) { dict[c] = d[c]; rev[d[c]] = +c; }
          recoverBuffer(); res(true);
        };
        tx.onerror = function () { res(false); };
      };
      rq.onerror = function () { res(false); };
    } catch (e) { res(false); }
  });
  function recoverBuffer() { try { var b = JSON.parse(localStorage.getItem(BUF) || "null"); if (b && b.r && b.r.length) put({ b: b.b, s: b.s, q: -1, r: b.r }); localStorage.removeItem(BUF); } catch (e) {} }
  function put(batch) { if (!db) return; try { var tx = db.transaction(["ev"], "readwrite"); tx.objectStore("ev").add(batch); } catch (e) {} }
  function flush() {
    timer = 0; flushers.forEach(function (f) { try { f(); } catch (e) {} });
    if (!rows.length && !dictDirty && !Object.keys(dirty).length) return;
    var batch = { b: base, s: sid, q: seq++, r: rows }; rows = [];
    if (db) {
      try {
        var tx = db.transaction(["ev", "blk", "meta"], "readwrite"), bs = tx.objectStore("blk");
        if (batch.r.length) tx.objectStore("ev").add(batch);
        // blk rows are stored as deltas since the last flush so two tabs add up instead of overwriting
        Object.keys(dirty).forEach(function (c) { var cur = stats[c], prev = flushed[c] || {}, d = { w: {} }, any = false; for (var f in cur) { if (f === "w") { for (var w in cur.w) { var x = cur.w[w] - ((prev.w || {})[w] || 0); if (x) { d.w[w] = x; any = true; } } } else if (f === "p" || f === "n") { d[f] = cur[f]; any = true; } else { var y = cur[f] - (prev[f] || 0); if (y) { d[f] = y; any = true; } } } if (any) { var rq = bs.get(+c); rq.onsuccess = function () { var m = rq.result || { w: {} }; for (var f2 in d) { if (f2 === "w") for (var w2 in d.w) m.w[w2] = (m.w[w2] || 0) + d.w[w2]; else if (f2 === "p" || f2 === "n") m[f2] = Math.max(m[f2] || 0, d[f2]); else m[f2] = (m[f2] || 0) + d[f2]; } bs.put(m, +c); }; flushed[c] = JSON.parse(JSON.stringify(cur)); } });
        dirty = {}; if (dictDirty) { tx.objectStore("meta").put(dict, "dict"); dictDirty = false; }
      } catch (e) {}
    } else if (batch.r.length) { try { var k = "wkt-ls", a = JSON.parse(localStorage.getItem(k) || "[]"); a.push(batch); while (JSON.stringify(a).length > 900000) a.shift(); localStorage.setItem(k, JSON.stringify(a)); } catch (e) {} }
    try { localStorage.removeItem(BUF); } catch (e) {}
  }
  var flushed = {};
  function mirror() { try { if (rows.length) localStorage.setItem(BUF, JSON.stringify({ b: base, s: sid, r: rows })); } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (document.hidden) { mirror(); flush(); } });
  window.addEventListener("pagehide", function () { mirror(); flush(); });

  /* ---- presence: real input, or something being read or spoken to the reader right now ---- */
  var lastIn = Date.now(), holds = {};
  ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll", "focus", "selectionchange"].forEach(function (e) { addEventListener(e, function () { lastIn = Date.now(); }, { passive: true, capture: true }); });
  function hold(id, on) { if (on) holds[id] = 1; else delete holds[id]; }
  /** true while text is being revealed or voiced and the reader has done *something* in the last 5 minutes */
  function holding() { for (var k in holds) return Date.now() - lastIn < PRESENCE_MS; return false; }

  /* ---- time in view per block (>= half visible, tab visible) ---- */
  function watch(el, key) {
    if (!("IntersectionObserver" in window)) return function () {};
    var vis = false, since = 0, ratio = 0;
    var emit = function () { if (!vis) return; var t = now(), ms = t - since; since = t; if (ms > 300) ev(T.view, key, ms, Math.round(ratio * 100)); };
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { ratio = e.intersectionRatio; var on = ratio >= .5 && !document.hidden; if (on && !vis) { vis = true; since = now(); } else if (!on && vis) { emit(); vis = false; } }); }, { threshold: [0, .5, 1] });
    io.observe(el); flushers.push(function () { if (document.hidden) { emit(); vis = false; } });
    return function () { emit(); io.disconnect(); };
  }

  /* ---- what the reader selects or copies, by block ---- */
  document.addEventListener("mouseup", function () { setTimeout(function () { try { var s = getSelection(), t = s && s.toString(); if (!t || t.length < 4) return; var n = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement), b = n && n.closest && n.closest("[data-wk]"); if (b) ev(T.select, b.dataset.wk, t.length); } catch (e) {} }, 0); });
  addEventListener("blur", function () { ev(T.focus, "page", 0); }); addEventListener("focus", function () { ev(T.focus, "page", 1); });

  /* ---- reading the data back ---- */
  function decode(r, base0) { var o = { t: base0, type: TN[r[1]] || r[1], key: dict[r[2]] || r[2], a: r[3], b: r[4], c: r[5] }; return o; }
  function allBatches() { return ready.then(function () { return new Promise(function (res) { if (!db) return res([]); var out = []; var tx = db.transaction(["ev"], "readonly"), c = tx.objectStore("ev").openCursor(); c.onsuccess = function () { var cur = c.result; if (cur) { out.push(cur.value); cur.continue(); } }; tx.oncomplete = function () { res(out); }; tx.onerror = function () { res(out); }; }); }); }
  function exportNdjson() {
    flush();
    return allBatches().then(function (batches) {
      var head = { wkt: V, did: did, exported: now(), types: TN, why: WN, dict: dict, stats: stats, collisions: collisions };
      return [JSON.stringify(head)].concat(batches.map(function (b) { return JSON.stringify(b); })).join("\n") + "\n";
    });
  }
  function download() {
    return exportNdjson().then(function (txt) {
      var b = new Blob([txt], { type: "application/x-ndjson" }), mk = URL["create" + "ObjectURL"], u = mk.call(URL, b), a = document.createElement("a");
      a.href = u; a.download = "wiskers-reading-" + new Date().toISOString().slice(0, 10) + ".ndjson"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { (URL["revoke" + "ObjectURL"]).call(URL, u); }, 3000);
    });
  }
  function clear() { return ready.then(function () { rows = []; stats = {}; dirty = {}; flushed = {}; if (!db) return; var tx = db.transaction(["ev", "blk", "meta"], "readwrite"); ["ev", "blk", "meta"].forEach(function (s) { tx.objectStore(s).clear(); }); }); }

  window.WKT = {
    v: V, T: T, WHY: WHY, did: did, sid: sid, ready: ready,
    code: code, key: function (c) { return dict[c]; },
    ev: ev, hold: hold, holding: holding, watch: watch, flush: flush,
    stat: function (key) { return stats[code(key)] || null; }, stats: function () { return stats; }, dict: function () { return dict; },
    recent: function (n) { return recentBuf.slice(-(n || 100)); },
    exportNdjson: exportNdjson, download: download, clear: clear
  };
})();
