// Pre-render the learning wisker's spoken text with Kokoro (Apache-2.0), voice af_heart, with word timings.
//
//   mkdir -p "$TMPDIR/kokoro" && (cd "$TMPDIR/kokoro" && npm init -y >/dev/null && npm i kokoro-js)
//   export NODE_USE_ENV_PROXY=1 KOKORO_JS="$TMPDIR/kokoro/node_modules/kokoro-js/dist/kokoro.js"
//   node scripts/render-learn-voice.mjs            record what is new or changed, on every shelf the page lists, and clear out old clips
//   node scripts/render-learn-voice.mjs --retime   recompute word times only; no audio is touched
//   node scripts/render-learn-voice.mjs --say [topic.json ...]   print the words that will be said and flag any it cannot say; needs no Kokoro
//
// ONLY=id,id limits it to some topics, SHELVES=maths,learn to some shelves (a limited run never deletes anything). SHARD=0/3 (then 1/3, 2/3) splits the work over several processes; each writes
// voice/manifest.shard-N.json, and the next run without SHARD folds those into manifest.json.
// Word times are exact, not estimated: Kokoro decides how many 25 ms frames each phoneme lasts before it makes the sound,
// and withDurations() reads that number out of the model. The phonemes are then matched back to our words (wordStarts).
// Safe to re-run: a clip is named by a hash of its spoken text and skipped if it exists.
// Needs macOS afconvert (WAV -> AAC). Writes public/practice/learn-telemetry/voice/.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../public/practice/learn-telemetry");
const out = join(root, "voice");
mkdirSync(out, { recursive: true });
// every shelf the page lists, read from the page itself: a shelf missing here would have its clips cleared out by a full run
const ALL = JSON.parse(/var SHELVES = (\[\[.*?\]\]);/s.exec(readFileSync(join(root, "index.html"), "utf8"))[1]).map((r) => r[0]);
const SHELVES = process.env.SHELVES ? process.env.SHELVES.split(",") : ALL;
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null; // concept ids; default: every concept with spoken:true
const SKIP = (process.env.SKIP || "").split(",");
const SHARD = process.env.SHARD ? process.env.SHARD.split("/").map(Number) : null; // "0/3": every third concept, into its own manifest, so several can run at once
const PARK = process.env.WAVDIR || join(process.env.TMPDIR || ".", "lvwav");
const VOICE = "af_heart", RATE = 24000, GAP = 0.16;
// phonemizer rethrows errors with its whole minified source; say just the error
for (const ev of ["uncaughtException", "unhandledRejection"]) process.on(ev, (e) => { console.error(String((e && e.stack) || e).slice(0, 800)); process.exit(1); });
const RETIME = process.argv.includes("--retime"), SAY = process.argv.includes("--say"), TIMING = 2; // TIMING: bump when the way word times are worked out changes, so --retime redoes them
const kokoroPath = SAY ? "" : process.env.KOKORO_JS || createRequire(import.meta.url).resolve("kokoro-js");
const { KokoroTTS, TextSplitterStream } = SAY ? {} : await import(pathToFileURL(kokoroPath));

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
  else if (/^\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(core)) { const [h, m, sec] = core.split(":"); core = int(+h) + (+m ? (+m < 10 ? " oh " : " ") + int(+m) : " o'clock") + (sec ? " and " + num(sec.replace(/^0(?=\d)/, "")) + " seconds" : ""); }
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
function trim(a) { // cut leading/trailing silence; return the audio and how many samples came off the front
  const f = frames(a), pk = Math.max(...f), th = pk * 0.03; let s = 0, e = f.length - 1;
  while (s < e && f[s] < th) s++; while (e > s && f[e] < th) e--;
  const n = Math.round(RATE * 0.005); const from = Math.max(0, (s - 2) * n); return { a: a.slice(from, Math.min(a.length, (e + 14) * n)), from };
}

/* ---- the model, with its own phoneme durations ---- */
const FRAME = 600, DUR = "/encoder/Clip_output_0"; // samples per duration frame; the graph's rounded, clipped frames per phoneme
const LEADIN = 0.04 * RATE; // a sound is heard about 40 ms before its frames begin (measured against word onsets after silences)
let tts = null, last = null, dry = false;
/** Load Kokoro and make the phoneme durations a second output. Protobuf merges a repeated message field, so naming one more
 *  graph output is a few bytes added to the end of the model we hold in memory; the file on disk is not changed. */
async function withDurations() {
  const t = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
  const tjPath = createRequire(kokoroPath).resolve("@huggingface/transformers"), { env } = createRequire(kokoroPath)("@huggingface/transformers");
  const ort = createRequire(tjPath)("onnxruntime-node");
  const field = (tag, body) => { const len = []; let n = body.length; do { len.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return Buffer.concat([Buffer.from([tag, ...len]), body]); };
  const model = readFileSync(join(env.cacheDir, "onnx-community/Kokoro-82M-v1.0-ONNX/onnx/model_quantized.onnx"));
  const threads = SHARD ? Math.max(1, Math.floor(8 / SHARD[1])) : 0;
  const sess = await ort.InferenceSession.create(Buffer.concat([model, field(0x3a, field(0x62, field(0x0a, Buffer.from(DUR))))]), { logSeverityLevel: 3, ...(threads ? { intraOpNumThreads: threads } : {}) });
  t.model = async (inp) => {
    if (dry) return { waveform: { data: new Float32Array(1) } };
    const feeds = {}; for (const k of Object.keys(inp)) feeds[k] = new ort.Tensor(inp[k].type, inp[k].data, inp[k].dims);
    const r = await sess.run(feeds); last = Array.from(r[DUR].data);
    if (last.reduce((x, y) => x + y, 0) * FRAME !== r.waveform.data.length) throw new Error("Kokoro's durations do not add up to its audio: the model has changed, check DUR and FRAME");
    return { waveform: r.waveform };
  };
  return t;
}
async function* say(text) { const sp = new TextSplitterStream(); sp.push(text); sp.close(); yield* tts.stream(sp, { voice: VOICE, speed: 1 }); }
/** The phoneme characters the model really gets: its tokenizer silently drops the ones it does not know, such as the mark in "n\u0329". */
const heard = (p) => [...p].filter((c) => tts.tokenizer.model.tokens_to_ids.has(c));
const PH = new Map(); // a word on its own -> its phonemes
async function phonemesOf(w) { if (!PH.has(w)) { dry = true; try { let p = ""; for await (const s of say(w)) p += heard(s.phonemes).join(""); PH.set(w, p.replace(/\s+/g, "")); } finally { dry = false; } } return PH.get(w); }

/** Which phoneme each spoken word starts on. The phonemizer runs small words together ("of the" -> "\u028cv\u00f0\u0259") and says some words
 *  differently in a sentence, so match the sentence's phonemes to the words' own phonemes with an edit-distance alignment. */
async function wordStarts(ph, words) {
  const R = [], own = []; for (let w = 0; w < words.length; w++) { if (w) { R.push(" "); own.push(-1); } for (const c of await phonemesOf(words[w])) { R.push(c); own.push(w); } }
  const H = [...ph], kind = (c) => /\s/.test(c) ? "s" : /[\u02c8\u02cc\u02d0]/.test(c) ? "m" : /[^\p{L}\p{M}\u1d4a\u1d7b]/u.test(c) ? "p" : /[aeiou\u0250-\u0252\u0254\u0258-\u025e\u0264\u026a\u026f\u0275\u028a\u028c\u028f\u00e6\u00f8\u0153\u1d4a\u1d7bAIOWYQ]/.test(c) ? "v" : "c";
  const GAPC = { s: 0.5, m: 0.2, p: 0.4, v: 1, c: 1 }, kr = R.map(kind), kh = H.map(kind);
  const sub = (i, j) => R[i] === H[j] ? 0 : kr[i] !== kh[j] ? 2.5 : kr[i] === "v" ? 0.5 : kr[i] === "c" ? 0.9 : 0.1;
  const n = R.length, m = H.length, D = new Float64Array((n + 1) * (m + 1)), at = (i, j) => i * (m + 1) + j;
  for (let i = 1; i <= n; i++) D[at(i, 0)] = D[at(i - 1, 0)] + GAPC[kr[i - 1]];
  for (let j = 1; j <= m; j++) D[at(0, j)] = D[at(0, j - 1)] + GAPC[kh[j - 1]];
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[at(i, j)] = Math.min(D[at(i - 1, j - 1)] + sub(i - 1, j - 1), D[at(i - 1, j)] + GAPC[kr[i - 1]], D[at(i, j - 1)] + GAPC[kh[j - 1]]);
  const first = new Array(words.length).fill(-1);
  for (let i = n, j = m; i > 0 && j > 0;) {
    const d = D[at(i, j)];
    if (Math.abs(d - D[at(i - 1, j - 1)] - sub(i - 1, j - 1)) < 1e-9) { i--; j--; if (own[i] >= 0) first[own[i]] = j; }
    else if (Math.abs(d - D[at(i - 1, j)] - GAPC[kr[i - 1]]) < 1e-9) i--; else j--;
  }
  // a word's first sound may have been dropped or matched late: step back to the space or stress mark just before it, never past the previous word
  let prev = -1; for (let w = 0; w < first.length; w++) {
    if (first[w] < 0) continue; let j = first[w], k = j; while (k > prev + 1 && j - k < 3 && kh[k - 1] !== "s") k--;
    if (k === 0 || kh[k - 1] === "s") j = k; else while (j > prev + 1 && kh[j - 1] === "m") j--;
    first[w] = j; prev = j;
  }
  for (let w = first.length - 1; w >= 0; w--) if (first[w] < 0) first[w] = w + 1 < first.length ? first[w + 1] : m; // a word with no sound of its own goes with the next one
  return { first, cost: D[at(n, m)] / Math.max(1, m) };
}

/* ---- gather the blocks to speak ---- */
function blocks(c) {
  const list = [];
  const walk = (rs, pre, sid) => (rs || []).forEach((r, i) => { const k = pre + i; list.push([sid, k, r.text]); if (r.example) list.push([sid, k + ":x", r.example]); if (r.cue) list.push([sid, k + ":c", r.cue.text]); walk(r.rungs, k + ".", sid); });
  if (c.map) for (const k of ["goal", "useful", "apply"]) list.push(["map", k, c.map[k]]);
  c.sections.forEach((s) => {
    if (s.intro) list.push([s.id, "i", s.intro]);
    if (s.setup) list.push([s.id, "s", s.setup]); // exampleLabel is a heading: shown, never voiced
    walk(s.rungs, "", s.id);
    ((s.unpack || {}).parts || []).forEach((p, i) => { list.push([s.id, "p" + i, p.plain]); if (p.example) list.push([s.id, "p" + i + ":x", p.example]); if (p.more) list.push([s.id, "p" + i + ":m", p.more.plain]); });
  });
  return list;
}

/** Display tokens of a text, and what is said for each. */
function script(raw) {
  const src = plain(raw), toks = src.match(/\S+\s*/g) || [], mtoks = marked(raw).match(/\S+\s*/g) || [];
  return { src, toks, saySrc: toks.map((t, i) => mtoks[i].includes("{{") ? speakVar(mtoks[i].trim()) : speak(t.trim(), (toks[i - 1] || "").trim(), (toks[i + 1] || "").trim())) };
}
if (SAY) {
  const files = process.argv.slice(2).filter((a) => a.endsWith(".json")), topics = (j) => j.groups ? j.groups.flatMap((g) => g.concepts) : j.sections ? [j] : Object.values(j).filter((c) => c && c.sections);
  let odd = 0;
  for (const f of files.length ? files : SHELVES.map((s) => join(root, "data", s + ".json"))) for (const c of topics(JSON.parse(readFileSync(f, "utf8")))) {
    if (files.length ? 0 : ONLY ? !ONLY.includes(c.id) : !c.spoken) continue;
    for (const [sid, key, raw] of blocks(c)) {
      const { toks, saySrc } = script(raw), bad = saySrc.map((w, i) => /[^A-Za-z0-9\s.,;:!?'\u2019"\u201c\u201d()\u00c0-\u024f\u2026\u2014-]/.test(w) ? `${toks[i].trim()} -> ${w}` : "").filter(Boolean);
      console.log(`${c.id}|${sid}|${key}: ${saySrc.join(" ")}`); if (bad.length) { odd += bad.length; console.log(`  CHECK: ${bad.join("; ")}`); }
    }
  }
  console.log(`${odd} words to check`); process.exit(0);
}

const read = (p) => existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
const shardPath = SHARD && join(out, `manifest.shard-${SHARD[0]}.json`), mainPath = join(out, "manifest.json");
const manifest = read(mainPath), mine = SHARD ? read(shardPath) : null; // a shard saves only what it did itself
if (SHARD) Object.assign(manifest, mine);
else for (const f of readdirSync(out)) if (/^manifest\.shard-\d+\.json$/.test(f)) { Object.assign(manifest, read(join(out, f))); unlinkSync(join(out, f)); }
const keep = (k, v) => { manifest[k] = v; if (mine) mine[k] = v; }, saveAll = () => writeFileSync(shardPath || mainPath, JSON.stringify(mine || manifest));
let nth = -1;
const want = new Set(); let made = 0, bad = 0, skipped = 0;
for (const shelf of SHELVES) {
  const data = JSON.parse(readFileSync(join(root, "data", shelf + ".json"), "utf8"));
  for (const g of data.groups) for (const c of g.concepts) {
    nth++; if (SKIP.includes(c.id) || (SHARD && nth % SHARD[1] !== SHARD[0])) continue;
    if (ONLY ? !ONLY.includes(c.id) : !c.spoken) continue;
    for (const [sid, key, raw] of blocks(c)) {
      const { src, toks, saySrc } = script(raw);
      const sig = createHash("sha1").update(VOICE + "|v2|" + saySrc.join(" ")).digest("hex").slice(0, 12), file = "v" + sig + ".m4a", mk = `${c.id}|${sid}|${key}`;
      want.add(file);
      const have = manifest[mk] && manifest[mk].f === file;
      // the words said are the same but the text on screen changed (a symbol, a dash): the page compares p, so keep it current or the clip is skipped
      if (have && manifest[mk].p !== src && manifest[mk].n === toks.length) keep(mk, { ...manifest[mk], p: src });
      else if (have && manifest[mk].p !== src) console.log(`${mk} NOT relabelled: the text now splits into a different number of words; delete its clip and record it again`);
      if (RETIME ? !have || manifest[mk].v === TIMING : have && (existsSync(join(out, file)) || existsSync(join(PARK, file.replace(".m4a", ".wav"))))) continue;
      tts ??= await withDurations();
      // sentences = runs of display tokens ending in . ! ? (kept whole so tokens stay in order)
      const sents = []; let cur = [];
      toks.forEach((t, i) => { cur.push(i); if (/[.!?]["')\u2019\u201d]*$/.test(t.trim()) && (i === toks.length - 1 || /^[A-Z("'\u2018\u201c]/.test(toks[i + 1]))) { sents.push(cur); cur = []; } });
      if (cur.length) sents.push(cur);
      const pieces = [], times = new Array(toks.length).fill(0); let off = 0, allOk = true;
      for (const si of sents) {
        const spokenWords = []; const owner = [];
        si.forEach((ti) => saySrc[ti].split(/\s+/).filter(Boolean).forEach((w) => { spokenWords.push(w); owner.push(ti); }));
        const auds = []; let ph = "", len = 0; const start = []; // start[j]: sample where phoneme j begins
        for await (const s of say(spokenWords.join(" "))) {
          const a = s.audio.audio, chars = heard(s.phonemes); if (last.length !== chars.length + 2) allOk = false; // the model pads one group of frames each side
          if (ph) { ph += " "; start.push(len); }
          let c = len + last[0] * FRAME; chars.forEach((_, j) => { start.push(c); c += (last[j + 1] || 0) * FRAME; }); ph += chars.join(""); auds.push(a); len += a.length;
        }
        const joined = new Float32Array(len); let p = 0; auds.forEach((a) => { joined.set(a, p); p += a.length; });
        const { a, from } = trim(joined), { first, cost } = await wordStarts(ph, spokenWords); if (cost > 0.35) allOk = false;
        const t = first.map((j) => Math.min(a.length, Math.max(0, (start[j] ?? len) - from - LEADIN)) / RATE);
        const seen = new Set(); owner.forEach((ti, w) => { if (!seen.has(ti)) { seen.add(ti); times[ti] = +(off + t[w]).toFixed(3); } });
        pieces.push(a); pieces.push(new Float32Array(Math.round(RATE * GAP))); off += a.length / RATE + GAP;
      }
      if (RETIME) { // the clip on disk stays: only trust the new times if this run made the very same length of audio
        const now = pieces.reduce((n, a) => n + a.length, 0) / RATE, was = manifest[mk].dur;
        if (Math.abs(now - was) > 0.011) { skipped++; console.log(`${mk} NOT retimed: recorded ${was}s, now ${now.toFixed(2)}s; delete its clip and record it again`); continue; }
        keep(mk, { ...manifest[mk], t: times, ok: allOk ? 1 : 0, v: TIMING }); made++; if (!allOk) bad++;
        if (made % 10 === 0) saveAll(); console.log(`${mk} retimed${allOk ? "" : " (words and phonemes match poorly: listen to it)"}`); continue;
      }
      const all = new Float32Array(pieces.reduce((n, a) => n + a.length, 0)); let q = 0; pieces.forEach((a) => { all.set(a, q); q += a.length; });
      const wav = join(process.env.TMPDIR || ".", `_learn${process.pid}.wav`); writeFileSync(wav, wav16(all));
      try { execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "48000", wav, join(out, file)], { stdio: "pipe" }); unlinkSync(wav); }
      catch { // the AAC encoder is unavailable in some sandboxes: park the WAV; convert later with scripts/convert-learn-voice.sh
        const park = PARK; mkdirSync(park, { recursive: true }); writeFileSync(join(park, file.replace(".m4a", ".wav")), readFileSync(wav)); unlinkSync(wav);
      }
      keep(mk, { f: file, dur: +(all.length / RATE).toFixed(2), n: toks.length, p: src, t: times, ok: allOk ? 1 : 0, v: TIMING });
      made++; if (!allOk) bad++;
      console.log(`${mk} ${toks.length} words ${manifest[mk].dur}s${allOk ? "" : " (words and phonemes match poorly: listen to it)"}`);
      saveAll();
    }
  }
}
// only a run over everything may clear out old audio: a partial run used to delete every other topic's clips
if (!RETIME && !ONLY && !SHARD && !process.env.SKIP && ALL.every((x) => SHELVES.includes(x))) {
  for (const k of Object.keys(manifest)) if (!want.has(manifest[k].f)) delete manifest[k];
  for (const f of readdirSync(out)) if (f.endsWith(".m4a") && !want.has(f)) unlinkSync(join(out, f));
}
saveAll();
console.log(`done: ${want.size} clips, ${made} ${RETIME ? "retimed" : "rendered"} now, ${bad} to listen to${skipped ? `, ${skipped} not retimed` : ""}`);
