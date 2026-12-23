// Pre-render the learning wisker's spoken text with Kokoro (Apache-2.0), voice af_heart, with word timings.
//
//   mkdir -p "$TMPDIR/kokoro" && (cd "$TMPDIR/kokoro" && npm init -y >/dev/null && npm i kokoro-js)
//   NODE_USE_ENV_PROXY=1 KOKORO_JS="$TMPDIR/kokoro/node_modules/kokoro-js/dist/kokoro.js" node scripts/render-learn-voice.mjs
//
// Kokoro's ONNX model returns audio only, no per-word times, so each sentence is aligned from its own audio:
// words are spread over the speech by phoneme weight, anchored on the silences the audio really has at commas
// and full stops. Safe to re-run: a clip is named by a hash of its spoken text and skipped if it exists.
// Needs macOS afconvert (WAV -> AAC). Writes public/practice/learn-telemetry/voice/.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../public/practice/learn-telemetry");
const out = join(root, "voice");
mkdirSync(out, { recursive: true });
const SHELVES = (process.env.SHELVES || "maths").split(",");
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null; // concept ids; default: every concept with spoken:true
const SKIP = (process.env.SKIP || "").split(",");
const SHARD = process.env.SHARD ? process.env.SHARD.split("/").map(Number) : null; // "0/3": every third concept, into its own manifest, so several can run at once
const PARK = process.env.WAVDIR || join(process.env.TMPDIR || ".", "lvwav");
const VOICE = "af_heart", RATE = 24000, GAP = 0.16;
const { KokoroTTS, TextSplitterStream } = await import(process.env.KOKORO_JS || "kokoro-js");

/* ---- text: what the screen shows (tokens) and what Kokoro is told to say ---- */
const marked = (t) => t.replace(/\[s\d+\]/g, "").replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\*\*/g, "");
const plain = (t) => marked(t).replace(/\{\{|\}\}/g, "");
// {{a}} marks a formula variable: it is said as the letter's name with a beat after it, never as the word "a"
const GREEK = { "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "Δ": "delta", "ε": "epsilon", "θ": "theta", "λ": "lambda", "μ": "mu", "ρ": "rho", "σ": "sigma", "Σ": "sigma", "τ": "tau" };
const varName = (v) => v.split("_").map((x) => GREEK[x] || x.toUpperCase()).join(" ");
function speakVar(tok) {
  return symbols(tok.replace(/\{\{([^{}]+)\}\}/g, (_, v) => " " + varName(v) + ", ").replace(/,\s*(?=[.,;:!?)])/g, "").replace(/\(\s*/g, "").replace(/\)/g, "").replace(/=/g, " equals ").replace(/[+]/g, " plus ").replace(/[−]/g, " minus ").replace(/[×·]/g, " times ").replace(/\s+([.,;:!?])/g, "$1").trim().split(/\s+/).map((w) => (/^\d+(\.\d+)?/.test(w) ? speak(w) : w)).join(" "));
}
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function int(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + int(n % 100) : "");
  if (n < 10000) return int(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + int(n % 1000) : "");
  return String(n).split("").map((d) => ONES[+d]).join(" ");
}
const SUP = { "⁻": "-", "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
function num(s) { // "0.73" -> "zero point seven three"
  const m = s.match(/^(\d+)(?:\.(\d+))?$/); if (!m) return s;
  return int(+m[1]) + (m[2] ? " point " + m[2].split("").map((d) => ONES[+d]).join(" ") : "");
}
/** Symbols the phonemizer drops or garbles, spelled out. */
function symbols(s) {
  return s.replace(/`/g, "").replace(/£(\d+(?:\.\d+)?)/g, "$1 pounds").replace(/log₂\s*/g, "log base two of ").replace(/β₁/gi, "beta one").replace(/β/gi, "beta").replace(/α/gi, "alpha")
    .replace(/√\s*/g, " the square root of ").replace(/²/g, " squared").replace(/′/g, " prime").replace(/\^/g, " to the ").replace(/±\s*/g, " plus or minus ").replace(/≈/g, " about ")
    .replace(/÷/g, " divided by ").replace(/ε/g, "epsilon").replace(/(\d)\s*\/\s*(?=\D)/g, "$1 over ").replace(/([A-Za-z])\/(?=[A-Za-z])/g, "$1 ").replace(/×/g, " times ").replace(/→/g, " to ").replace(/−\s*/g, " minus ").replace(/(\d)\s*\/\s*(\d)/g, "$1 out of $2").replace(/&/g, " and ").replace(/[–_]/g, " ").replace(/\s+/g, " ").trim();
}
/** One display token -> the words to say (trailing punctuation kept so Kokoro still pauses). */
function speak(tok, prev = "", next = "") {
  const lead = (tok.match(/^[("'\u2018\u201c]+/) || [""])[0], trail = (tok.match(/[).,;:!?"'\u2019\u201d]+$/) || [""])[0];
  let core = tok.slice(lead.length, tok.length - trail.length);
  // A capital A mid-sentence is the letter (Question A), not the article; a lone letter before "(" gets a beat so it is not swallowed by the word before it.
  const atStart = !prev || /[.!?]["')\u2019\u201d]*$/.test(prev);
  if (/^[A-HJ-Z]$/.test(core) && !(core === "A" && atStart)) { core = core === "A" ? "A" : core; if (!trail && (core === "A" || /^\(/.test(next))) core = core + ","; }
  else if (/^S-/.test(core)) core = "ess " + core.slice(2).replace(/-/g, " ");
  else if (core === "=") core = "equals"; else if (core === "+") core = "plus"; else if (core === "/") core = "over"; else if (core === "×") core = "times";
  else if (/^e[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(core)) { const x = [...core.slice(1)].map((c) => SUP[c]).join(""); core = "e to the " + (x.startsWith("-") ? "minus " + int(+x.slice(1)) : int(+x)); }
  else if (/^e²$/.test(core)) core = "e squared";
  else if (/^[−+]\d/.test(core)) core = (core[0] === "−" ? "minus " : "plus ") + num(core.slice(1));
  else if (/^\d+(\.\d+)?%$/.test(core)) core = num(core.slice(0, -1)) + " percent";
  else if (/^\d+(\.\d+)?$/.test(core)) core = num(core);
  else if (/^\d+-[a-z]/i.test(core)) core = int(+core.split("-")[0]) + " " + core.split("-").slice(1).join(" ");
  else core = core.replace(/-/g, " ");
  // The phonemizer guesses the adjective ("sep-rit") for the verb after most words; this spelling forces "sep-a-rate".
  if (/^separates?$/i.test(core) && !/^(a|an|the|one|two|three|its|their|keep|kept|is|are|be|each|no)$/i.test(prev)) core = core.replace(/separ/i, (m) => m.slice(0, 3) + "er");
  return symbols(lead.replace(/["'\u2018\u201c(]/g, "") + core + trail) || ",";
}

/* ---- audio helpers ---- */
function wav16(f32) {
  const b = Buffer.alloc(44 + f32.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + f32.length * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(f32.length * 2, 40);
  for (let i = 0; i < f32.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f32[i])) * 32767), 44 + i * 2);
  return b;
}
function frames(a, ms = 5) { const n = Math.round(RATE * ms / 1000), r = []; for (let i = 0; i + n <= a.length; i += n) { let s = 0; for (let j = 0; j < n; j++) s += a[i + j] * a[i + j]; r.push(Math.sqrt(s / n)); } return r; }
function trim(a) { // cut leading/trailing silence; return audio and nothing else
  const f = frames(a), pk = Math.max(...f), th = pk * 0.03; let s = 0, e = f.length - 1;
  while (s < e && f[s] < th) s++; while (e > s && f[e] < th) e--;
  const n = Math.round(RATE * 0.005); return a.slice(Math.max(0, (s - 2) * n), Math.min(a.length, (e + 14) * n));
}
function silences(a, minMs = 70) { // internal silent runs, in seconds
  const f = frames(a), pk = Math.max(...f), th = pk * 0.02, runs = []; let st = -1;
  f.forEach((v, i) => { if (v < th) { if (st < 0) st = i; } else if (st >= 0) { if ((i - st) * 5 >= minMs) runs.push([st * 0.005, i * 0.005]); st = -1; } });
  return runs;
}

/** Start time (s) of each spoken word, from the sentence's audio and its phonemes. */
function align(audio, phonemes, words) {
  const dur = audio.length / RATE, W = words.length, pw = phonemes.split(/\s+/).filter(Boolean);
  const isPause = (s) => /[,;:.!?\u2014\u2026]$/.test(s);
  let wts, pause;
  if (pw.length === W) { wts = pw.map((p) => Math.max(1, p.replace(/[,;:.!?\u2014\u2026"]/g, "").length)); pause = pw.map(isPause); }
  else { wts = words.map((w) => Math.max(1, w.replace(/[^a-z0-9]/gi, "").length * 0.8)); pause = words.map(isPause); }
  const sil = silences(audio), K = pause.slice(0, -1).filter(Boolean).length;
  let marks = sil.slice().sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])).slice(0, K).sort((x, y) => x[0] - y[0]);
  const idx = []; pause.forEach((p, i) => { if (p && i < W - 1) idx.push(i); });
  // pair the n-th pause word with the n-th silence; if audio showed fewer silences than commas, keep the longest-priority ones
  const use = idx.slice(0, marks.length);
  const t = new Array(W).fill(0); let seg0 = 0, a = 0;
  const place = (from, to, tA, tB) => { const sum = wts.slice(from, to + 1).reduce((x, y) => x + y, 0); let c = tA; for (let i = from; i <= to; i++) { t[i] = c; c += (tB - tA) * wts[i] / sum; } };
  use.forEach((wi, k) => { place(seg0, wi, a, marks[k][0]); seg0 = wi + 1; a = marks[k][1]; });
  place(seg0, W - 1, a, dur);
  return { t, dur, ok: pw.length === W, sil: sil.length, K };
}

/* ---- gather the blocks to speak ---- */
function blocks(c) {
  const list = [];
  const walk = (rs, pre, sid) => (rs || []).forEach((r, i) => { const k = pre + i; list.push([sid, k, r.text]); if (r.example) list.push([sid, k + ":x", r.example]); if (r.cue) list.push([sid, k + ":c", r.cue.text]); walk(r.rungs, k + ".", sid); });
  if (c.map) for (const k of ["goal", "useful", "apply"]) list.push(["map", k, c.map[k]]);
  c.sections.forEach((s) => {
    if (s.intro) list.push([s.id, "i", s.intro]);
    walk(s.rungs, "", s.id);
    ((s.unpack || {}).parts || []).forEach((p, i) => { list.push([s.id, "p" + i, p.plain]); if (p.example) list.push([s.id, "p" + i + ":x", p.example]); if (p.more) list.push([s.id, "p" + i + ":m", p.more.plain]); });
  });
  return list;
}

const read = (p) => existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
const manifestPath = join(out, SHARD ? `manifest.shard-${SHARD[0]}.json` : "manifest.json");
const manifest = SHARD ? { ...read(join(out, "manifest.json")), ...read(manifestPath) } : read(manifestPath);
let nth = -1;
const want = new Set(); let tts = null, made = 0, bad = 0;
for (const shelf of SHELVES) {
  const data = JSON.parse(readFileSync(join(root, "data", shelf + ".json"), "utf8"));
  for (const g of data.groups) for (const c of g.concepts) {
    nth++; if (SKIP.includes(c.id) || (SHARD && nth % SHARD[1] !== SHARD[0])) continue;
    if (ONLY ? !ONLY.includes(c.id) : !c.spoken) continue;
    for (const [sid, key, raw] of blocks(c)) {
      const src = plain(raw), toks = src.match(/\S+\s*/g) || [], mtoks = marked(raw).match(/\S+\s*/g) || [], saySrc = toks.map((t, i) => mtoks[i].includes("{{") ? speakVar(mtoks[i].trim()) : speak(t.trim(), (toks[i - 1] || "").trim(), (toks[i + 1] || "").trim()));
      const sig = createHash("sha1").update(VOICE + "|v2|" + saySrc.join(" ")).digest("hex").slice(0, 12), file = "v" + sig + ".m4a", mk = `${c.id}|${sid}|${key}`;
      want.add(file);
      if (manifest[mk] && manifest[mk].f === file && (existsSync(join(out, file)) || existsSync(join(PARK, file.replace(".m4a", ".wav"))))) continue;
      tts ??= await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
      // sentences = runs of display tokens ending in . ! ? (kept whole so tokens stay in order)
      const sents = []; let cur = [];
      toks.forEach((t, i) => { cur.push(i); if (/[.!?]["')\u2019\u201d]*$/.test(t.trim()) && (i === toks.length - 1 || /^[A-Z("'\u2018\u201c]/.test(toks[i + 1]))) { sents.push(cur); cur = []; } });
      if (cur.length) sents.push(cur);
      const pieces = [], times = new Array(toks.length).fill(0); let off = 0, allOk = true;
      for (const si of sents) {
        const spokenWords = []; const owner = [];
        si.forEach((ti) => saySrc[ti].split(/\s+/).filter(Boolean).forEach((w) => { spokenWords.push(w); owner.push(ti); }));
        const sp = new TextSplitterStream(); sp.push(spokenWords.join(" ")); sp.close();
        const auds = [], phs = [];
        for await (const s of tts.stream(sp, { voice: VOICE, speed: 1 })) { auds.push(s.audio.audio); phs.push(s.phonemes); }
        const len = auds.reduce((n, a) => n + a.length, 0), joined = new Float32Array(len); let p = 0; auds.forEach((a) => { joined.set(a, p); p += a.length; });
        const a = trim(joined), al = align(a, phs.join(" "), spokenWords); if (!al.ok) allOk = false;
        const seen = new Set(); owner.forEach((ti, w) => { if (!seen.has(ti)) { seen.add(ti); times[ti] = +(off + al.t[w]).toFixed(3); } });
        pieces.push(a); pieces.push(new Float32Array(Math.round(RATE * GAP))); off += a.length / RATE + GAP;
      }
      const all = new Float32Array(pieces.reduce((n, a) => n + a.length, 0)); let q = 0; pieces.forEach((a) => { all.set(a, q); q += a.length; });
      const wav = join(process.env.TMPDIR || ".", `_learn${process.pid}.wav`); writeFileSync(wav, wav16(all));
      try { execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "48000", wav, join(out, file)], { stdio: "pipe" }); unlinkSync(wav); }
      catch { // the AAC encoder is unavailable in some sandboxes: park the WAV; convert later with scripts/convert-learn-voice.sh
        const park = PARK; mkdirSync(park, { recursive: true }); writeFileSync(join(park, file.replace(".m4a", ".wav")), readFileSync(wav)); unlinkSync(wav);
      }
      manifest[mk] = { f: file, dur: +(all.length / RATE).toFixed(2), n: toks.length, p: src, t: times, ok: allOk ? 1 : 0 };
      made++; if (!allOk) bad++;
      console.log(`${mk} ${toks.length} words ${manifest[mk].dur}s${allOk ? "" : " (alignment fell back to word length)"}`);
      writeFileSync(manifestPath, JSON.stringify(manifest));
    }
  }
}
// only a run over everything may clear out old audio: a partial run used to delete every other topic's clips
if (!ONLY && !SHARD && !process.env.SKIP && ["maths", "psych", "learn", "design"].every((x) => SHELVES.includes(x))) {
  for (const k of Object.keys(manifest)) if (!want.has(manifest[k].f)) delete manifest[k];
  for (const f of readdirSync(out)) if (f.endsWith(".m4a") && !want.has(f)) unlinkSync(join(out, f));
}
writeFileSync(manifestPath, JSON.stringify(manifest));
console.log(`done: ${want.size} clips, ${made} rendered now, ${bad} used the fallback alignment`);
