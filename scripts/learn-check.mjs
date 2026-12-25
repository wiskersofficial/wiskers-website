// Checks the learning wisker's topics: public/practice/learn-telemetry/data/<shelf>.json
// against schemas/learn-topic.schema.json, plus the rules a schema cannot say (links between topics,
// [[term]] references, quiz answers, shelves registered in index.html). Format and rules: docs/learn-topics.md.
//
//   npm run check:learn              errors fail (exit 1), warnings do not
//   npm run check:learn -- --strict-scenes   an outside lesson or scene named before it is introduced is an error
//   npm run check:learn -- --links   also open every source URL (needs the network; not run in CI)
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "public/practice/learn-telemetry");
const read = (p) => readFileSync(p, "utf8");
const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

const html = read(path.join(dir, "index.html"));
const shelfList = /var SHELVES = (\[\[.*?\]\]);/s.exec(html);
if (!shelfList) { console.error("learn-check: could not find `var SHELVES = [[...]]` in index.html"); process.exit(2); }
let shelfRows;
try { shelfRows = JSON.parse(shelfList[1]); } catch { console.error("learn-check: SHELVES in index.html is not a plain list of [file, label, icon] rows"); process.exit(2); }
if (!shelfRows.every((r) => Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === "string" && x))) { console.error("learn-check: every SHELVES row must be exactly [file, label, icon]"); process.exit(2); }
const shelves = shelfRows.map((r) => r[0]);

const ajv = new Ajv2020({ allErrors: true });
const validate = ajv.compile(JSON.parse(read(path.join(root, "schemas/learn-topic.schema.json"))));

const glossary = JSON.parse(read(path.join(dir, "data/glossary.json")));
const glossaryTerms = new Set(Object.keys(glossary.terms || {}).map((t) => t.toLowerCase()));
for (const [t, d] of Object.entries(glossary.terms || {})) if (typeof d !== "string" || d.length < 10) err(`glossary/${t}`, "definition missing or too short");

// Outside lessons and scenes the topics lean on. A panel may not name one until the topic has introduced it.
const scenes = JSON.parse(read(path.join(dir, "data/scenes.json"))).scenes.map((s) => {
  if (!/^[a-z-]+$/.test(s.id || "") || !s.name || !(s.what && s.what.length > 20) || !s.match) err(`scenes/${s.id}`, "needs id, name, what (a one-line description) and match");
  return { ...s, re: new RegExp(s.match, "i") };
});
const strictScenes = process.argv.includes("--strict-scenes");
const early = [];

const topics = [];
for (const shelf of shelves) {
  const file = path.join(dir, "data", `${shelf}.json`);
  if (!existsSync(file)) { err(`shelf ${shelf}`, `listed in index.html SHELVES but data/${shelf}.json does not exist`); continue; }
  const raw = read(file);
  const data = JSON.parse(raw);
  if (JSON.stringify(data, null, 1) !== raw) warn(`data/${shelf}.json`, "not in the standard layout (JSON.stringify with indent 1, no trailing newline); edits will make noisy diffs");
  if (!Array.isArray(data.groups) || !data.groups.length) { err(`data/${shelf}.json`, "needs a non-empty `groups` array"); continue; }
  for (const g of data.groups) {
    if (typeof g.name !== "string" || typeof g.blurb !== "string" || !Array.isArray(g.concepts)) { err(`data/${shelf}.json`, `group "${g.name}" needs name, blurb and concepts`); continue; }
    for (const t of g.concepts) topics.push({ shelf, group: g.name, t });
  }
}

const ids = new Map();
for (const { shelf, t } of topics) {
  const where = `${shelf}/${t.id}`;
  if (ids.has(t.id)) err(where, `id already used in ${ids.get(t.id)}`);
  ids.set(t.id, shelf);
  if (!validate(t)) for (const e of validate.errors) err(where, `${e.instancePath || "(topic)"} ${e.message}${e.params && e.params.additionalProperty ? ` "${e.params.additionalProperty}"` : ""}`);
}

const today = new Date().toISOString().slice(0, 10);
for (const { shelf, t } of topics) {
  const where = `${shelf}/${t.id}`;
  JSON.stringify(t, (k, v) => { if (typeof v === "string" && /\bTODO\b/.test(v)) err(where, `unfinished placeholder: "${v.slice(0, 50)}"`); return v; });
  for (const k of ["next", "prereq"]) for (const id of t[k] || []) { if (!ids.has(id)) err(where, `${k} lists "${id}", which is not a topic`); if (id === t.id) err(where, `${k} lists the topic itself`); }
  const secs = t.sections || [];
  const secIds = new Set();
  for (const s of secs) {
    if (secIds.has(s.id)) err(where, `section id "${s.id}" used twice`);
    secIds.add(s.id);
    if (s.id && s.kind && !/^lesson\d*$/.test(s.id) && !s.id.startsWith(s.kind)) err(where, `section "${s.id}" has kind "${s.kind}"; the id must start with the kind (a "lesson" id may have any kind)`);
    for (const q of s.quiz || []) quizRules(where, s.id, q);
  }
  sceneRules(where, secs);
  if (t.diagramAt) { const [sid, n] = t.diagramAt.split("."); if (!((secs.find((s) => s.id === sid) || {}).rungs || [])[n - 1]) err(where, `diagramAt "${t.diagramAt}" is not a step of this topic`); }
  const steps = Object.keys(t.map?.steps || {});
  for (const id of secIds) if (!steps.includes(id)) err(where, `map.steps has no line for section "${id}"`);
  for (const id of steps) if (!secIds.has(id)) err(where, `map.steps has "${id}", which is not a section`);
  for (const q of t.quizzes || []) for (const id of [q.after, ...(q.covers || [])]) if (!secIds.has(id)) err(where, `quizzes refers to section "${id}", which does not exist`);
  for (const q of t.quizzes || []) if (!secs.some((x) => (q.covers || []).includes(x.id) && (x.quiz || []).length)) err(where, `quiz panel "${q.head}" covers no section with questions, so it would be empty`);
  // At load the page replaces each section's `kind` with its id (the data kind only styles it), so a quizzes panel lists section ids.
  const withQuiz = secs.filter((x) => (x.quiz || []).length);
  if (withQuiz.length && (t.quizzes || []).length) {
    const covered = new Set((t.quizzes || []).flatMap((q) => q.covers || []));
    for (const x of withQuiz) if (!covered.has(x.id)) err(where, `section "${x.id}" has quiz questions but no quizzes panel covers "${x.id}", so they never show (covers lists section ids: "what", "what2", ...)`);
  }
  if (t.check && t.check.options && t.check.answer >= t.check.options.length) err(where, "check.answer is past the end of check.options");
  const own = new Set(Object.keys(t.terms || {}).map((x) => x.toLowerCase()));
  const seen = new Set();
  JSON.stringify(t, (k, v) => { if (typeof v === "string") for (const m of v.matchAll(/\[\[([^\]]+)\]\]/g)) seen.add(m[1]); return v; });
  for (const raw of seen) {
    const term = raw.replace(/\{\{|\}\}/g, "").toLowerCase(); // [[{{ε}}]] is the term ε: {{ }} only marks a variable for the voice
    if (!own.has(term) && !glossaryTerms.has(term)) warn(where, `[[${raw}]] is in neither the topic's terms nor data/glossary.json`);
  }
  for (const s of t.sources || []) if (s.url && s.url.startsWith("http://")) warn(where, `source ${s.id} is plain http: ${s.url}`);
  if (t.kind === "regulation") {
    if (t.as_of > today) err(where, `as_of ${t.as_of} is in the future`);
    if (t.review_by < t.as_of) err(where, "review_by is before as_of");
    else if (t.review_by < today) warn(where, `review_by ${t.review_by} has passed: re-check the sources and update as_of`);
  }
}

// Introduced means: an `intro` panel, or a `setup`, names it in this panel or an earlier one.
function sceneRules(where, secs) {
  const said = (v) => { const out = []; JSON.stringify(v ?? null, (k, x) => { if (typeof x === "string") out.push(x); return x; }); return out.join("\n").replace(/\*\*|\[\[|\]\]/g, ""); };
  for (const sc of scenes) {
    let known = false;
    for (const s of secs) {
      if (sc.re.test(said(s.setup)) || (s.kind === "intro" && sc.re.test(said([s.intro, s.rungs])))) known = true;
      if (known) break;
      const { head, intro, rungs, unpack, recap, quiz } = s;
      const hit = sc.re.exec(said([head, intro, rungs, unpack, recap, quiz]));
      if (hit) { early.push({ where, scene: sc, sec: s.id, hit: hit[0] }); break; }
    }
  }
}

function quizRules(where, sec, q) {
  const w = `${where} section ${sec}`;
  if (!q.type && q.options && q.answer >= q.options.length) err(w, "quiz answer is past the end of its options");
  if (q.type === "sort") for (const [, bin] of q.items || []) if (!(bin >= 0 && bin < (q.bins || []).length)) err(w, "sort item points at a bin that does not exist");
  if (q.type === "build") {
    const gaps = (q.parts || []).filter((p) => p === null).length;
    if (gaps !== (q.answer || []).length) err(w, "build quiz: number of answers differs from number of gaps");
    for (const a of q.answer || []) if (!(q.bank || []).includes(a)) err(w, `build quiz: answer ${a} is not in the bank`);
  }
  if (q.type === "match" && (q.left || []).length !== (q.right || []).length) err(w, "match quiz: left and right differ in length");
}

// The page has one source of sound, the player inside VOICE, which is silent when the reader's Voice switch is off. Anything else could speak with the voice off.
const page = read(path.join(dir, "index.html")), sounds = page.match(/new (?:window\.)?(?:Audio|(?:webkit)?AudioContext|SpeechSynthesisUtterance)\b|speechSynthesis|<(?:audio|video)\b|createElement\(["'](?:audio|video)/g) || [];
if (sounds.length !== 1 || sounds[0] !== "new Audio") err("index.html", `sound must come only from VOICE (one "new Audio"), found: ${sounds.join(", ") || "none"}`);

const manifestFile = path.join(dir, "voice/manifest.json");
if (existsSync(manifestFile)) {
  const orphans = new Set();
  for (const k of Object.keys(JSON.parse(read(manifestFile)))) { const id = k.split("|")[0]; if (!ids.has(id)) orphans.add(id); }
  for (const id of orphans) warn("voice/manifest.json", `clips for "${id}", which is not a topic`);
}

if (process.argv.includes("--links")) {
  // One request at a time per site, with a pause, and one retry after a 429: bursts get rate-limited by the regulators' sites.
  const urls = new Map();
  for (const { shelf, t } of topics) for (const s of t.sources || []) urls.set(s.url, `${shelf}/${t.id}`);
  const byHost = new Map();
  for (const [url, where] of urls) { const h = new URL(url).host; byHost.set(h, [...(byHost.get(h) || []), [url, where]]); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const probe = async (url) => fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(15000) });
  await Promise.all([...byHost.values()].map(async (list) => {
    for (const [url, where] of list) {
      try {
        let r = await probe(url);
        if (r.status === 429) { await sleep(4000); r = await probe(url); }
        if (r.status === 429) warn(where, `source ${url} is rate-limited (429): could not check`);
        else if (r.status >= 400 && r.status !== 403 && r.status !== 405) warn(where, `source ${url} answered ${r.status}`);
      } catch (e) { warn(where, `source ${url} did not answer (${e.name})`); }
      await sleep(700);
    }
  }));
}

for (const e of early) (strictScenes ? err : warn)(e.where, `panel "${e.sec}" says "${e.hit}" but nothing has introduced ${e.scene.name} yet: add a \`setup\` there, or an \`intro\` panel`);
for (const w of warnings) console.log("warn  " + w);
for (const e of errors) console.log("ERROR " + e);
if (early.length) {
  console.log(`\nnot introduced yet: ${early.length} places in ${new Set(early.map((e) => e.where)).size} topics (${strictScenes ? "errors" : "warnings for now; --strict-scenes makes them errors"})`);
  for (const sc of scenes) { const n = early.filter((e) => e.scene === sc).map((e) => e.where.split("/")[1]); if (n.length) console.log(`  ${sc.name}: ${n.length} (${n.join(", ")})`); }
}
console.log(`learn-check: ${topics.length} topics on ${shelves.length} shelves, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
