// Adds a skeleton topic to the learning wisker, in the layout the checker expects.
//
//   npm run learn:new -- <shelf> <topic-id> "<Title>" --group "<existing group name>" [--kind regulation]
//   npm run learn:new -- law gdpr "GDPR" --new-shelf "Law and privacy" --icon "§" --group "Data protection" --blurb "..." --kind regulation
//   ... --panels intro,what,lesson,trap   the teaching panels to start with (default: intro,what). Any kinds, any order, any number.
//
// Every placeholder starts with TODO, and `npm run check:learn` fails while any TODO is left, so an
// unfinished skeleton cannot be merged. Format and rules: docs/learn-topics.md.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "public/practice/learn-telemetry");
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); if (i < 0) return undefined; const [v] = args.splice(i, 2).slice(1); return v ?? true; };
const newShelf = flag("new-shelf"), icon = flag("icon"), groupName = flag("group"), blurb = flag("blurb"), kind = flag("kind") || "concept", panels = String(flag("panels") || "intro,what").split(",");
const [shelf, id, title] = args;
const die = (m) => { console.error("learn-new: " + m); process.exit(1); };

if (!shelf || !id || !title) die('usage: npm run learn:new -- <shelf> <topic-id> "<Title>" --group "<group name>" [--kind regulation] [--new-shelf "<Label>" --icon "<one character>"] [--blurb "<new group blurb>"]');
if (!/^[a-z0-9-]{1,48}$/.test(id)) die("topic id must be lower case letters, digits and hyphens, at most 48 characters");
if (!/^[a-z0-9-]+$/.test(shelf)) die("shelf must be lower case letters, digits and hyphens");
if (!groupName) die('say which group the topic goes in: --group "<name>"');
if (panels.some((p) => !/^(intro|lesson|what|why|maths|wisker|design|trap|recap|evidence)[0-9]*$/.test(p)) || new Set(panels).size !== panels.length) die("--panels is a list of section ids, each used once: intro, lesson, what, why, maths, wisker, design, trap, recap, evidence, with an optional number (what2)");
if (!["concept", "regulation"].includes(kind)) die("--kind must be concept or regulation");

const indexPath = path.join(dir, "index.html");
let html = readFileSync(indexPath, "utf8");
const m = /var SHELVES = (\[\[.*?\]\]);/s.exec(html);
if (!m) die("could not find SHELVES in index.html");
const shelves = [...m[1].matchAll(/\["([a-z0-9-]+)"/g)].map((x) => x[1]);
const file = path.join(dir, "data", `${shelf}.json`);

if (!shelves.includes(shelf)) {
  if (!newShelf || !icon) die(`"${shelf}" is not a shelf (${shelves.join(", ")}). To add one: --new-shelf "<Label>" --icon "<one character>"`);
  html = html.replace(m[0], `var SHELVES = ${m[1].slice(0, -1)}, [${[shelf, newShelf, icon].map((x) => JSON.stringify(x)).join(", ")}]];`);
  writeFileSync(indexPath, html);
  console.log(`added shelf "${newShelf}" to SHELVES in index.html`);
} else if (newShelf) die(`shelf "${shelf}" already exists`);

const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { groups: [] };
for (const g of data.groups) if (g.concepts.some((t) => t.id === id)) die(`topic id "${id}" already exists in ${shelf}`);
for (const s of shelves) if (s !== shelf && existsSync(path.join(dir, "data", `${s}.json`)) && JSON.parse(readFileSync(path.join(dir, "data", `${s}.json`), "utf8")).groups.some((g) => g.concepts.some((t) => t.id === id))) die(`topic id "${id}" already exists in ${s}`);
let group = data.groups.find((g) => g.name === groupName);
if (!group) {
  if (!blurb) die(`no group "${groupName}" in ${shelf}: ${data.groups.map((g) => `"${g.name}"`).join(", ") || "(none yet)"}. To create it add --blurb "<one sentence>"`);
  group = { name: groupName, blurb, concepts: [] };
  data.groups.push(group);
}

const rung = (label) => ({ label, text: "TODO write this in plain words, two or three sentences." });
const HEADS = { intro: "what this is and why you are here, nothing assumed", lesson: "the next idea", what: "what it is", why: "why it matters", maths: "the sums", wisker: "what it means in a wisker", design: "what to build", trap: "the common mistake", recap: "side by side", evidence: "what the research found" };
const section = (sid) => ({ id: sid, kind: sid.replace(/[0-9]+$/, ""), head: `TODO ${HEADS[sid.replace(/[0-9]+$/, "")]}`, intro: "TODO one sentence saying what the reader will see and why.", rungs: [rung("In plain words")] });
const topic = {
  id, title,
  tagline: "TODO one sentence under the title, 20 to 240 characters.",
  purpose: "protect", level: 3, diagram: "none",
  ratings: { ease: 3, signal: 3, data: 3, payoff: 3, evidence: 3 },
  sections: panels.map(section),
  terms: { "TODO term": "TODO plain definition of the term." },
  check: { q: "TODO one question that tests the idea in a new situation.", options: ["TODO right answer", "TODO tempting wrong answer", "TODO plain wrong answer"], answer: 0, why: "TODO why that answer is right." },
  next: [], prereq: [],
  sources: [{ id: "s1", label: "TODO author or body, title, year", url: "https://example.org/TODO" }],
  spoken: false,
  map: { goal: "TODO", useful: "TODO", apply: "TODO", formula: "", steps: Object.fromEntries(panels.map((p) => [p, "TODO"])), legend: [] },
};
if (kind === "regulation") {
  const today = new Date().toISOString().slice(0, 10);
  const review = new Date(Date.now() + 183 * 864e5).toISOString().slice(0, 10);
  Object.assign(topic, { kind, jurisdiction: ["UK"], as_of: today, review_by: review, disclaimer: "Education, not legal advice." });
}
group.concepts.push(topic);
writeFileSync(file, JSON.stringify(data, null, 1));
console.log(`added "${id}" to ${path.relative(root, file)} in group "${groupName}". Add, drop or reorder panels freely (keep map.steps in step). Fill in every TODO, then: npm run check:learn`);
