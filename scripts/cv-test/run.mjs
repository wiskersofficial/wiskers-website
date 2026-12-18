#!/usr/bin/env node
// Tests CV reading on the generated CVs (scripts/cv-test/make.mjs) and scores it against the known right answers.
//   node scripts/cv-test/run.mjs --extract                       text reading only (no AI, free, no server): is the text coming out of each file right?
//   node scripts/cv-test/run.mjs --url http://127.0.0.1:8788 --models a,b   also asks a running test server (npm run cv-test:serve) to read each CV
//                                                                with each model and scores the answers. THIS USES THE SHARED FREE AI ALLOWANCE
//                                                                (Parley's meeting transcripts draw from it too): it prints the neurons spent.
// The text is read with the same code the browser uses (public/portfolio-creator/cv-extract.js).
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './make.mjs';
import { cvText } from '../../public/portfolio-creator/cv-extract.js';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d = '') => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const base = arg('--url').replace(/\/$/, ''), models = arg('--models').split(',').filter(Boolean), extractOnly = process.argv.includes('--extract');
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const has = (hay, needle) => needle && norm(hay).includes(norm(needle));
const url = (u) => String(u).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

const files = build(join(here, 'out'));
const texts = {};
console.log('== 1. Reading the text out of each file (no AI)');
for (const f of files) {
  const buf = readFileSync(f.path);
  const text = await cvText(new File([buf], f.name));
  texts[f.id] = text;
  if (!f.truth) { console.log(`${f.id.padEnd(22)} ${String(text.length).padStart(5)} chars   ${text.length < 80 ? 'OK: unreadable, the form would ask by hand' : 'UNEXPECTED: text found in a scan'}`); continue; }
  const t = f.truth;
  const want = [t.fullName, ...t.roles.map((r) => r.org), ...t.skills, ...t.education.map((e) => e.where), ...t.links.map((l) => l.replace('https://', ''))].filter(Boolean);
  const seen = want.filter((w) => has(text, w));
  console.log(`${f.id.padEnd(22)} ${String(text.length).padStart(5)} chars   ${seen.length}/${want.length} known facts present in the text${seen.length < want.length ? '   missing: ' + want.filter((w) => !seen.includes(w)).join(', ') : ''}`);
}
if (extractOnly || !base) process.exit(0);

// ---- score an answer against the truth ----
function score(found, f) {
  const t = f.truth, text = texts[f.id], r = {};
  const recall = (want, got) => (want.length ? want.filter((w) => got.some((g) => has(g, w) || has(w, g))).length / want.length : null);
  r.name = has(found.fullName, t.fullName.replace(/^Dr\.? /, '')) ? 1 : 0;
  r.place = t.location ? (has(found.location, t.location.split(',')[0]) ? 1 : 0) : (found.location ? 0 : 1);          // a CV with no place must not get one invented
  r.languages = t.languages.length ? recall(t.languages, found.languages) : (found.languages.length ? 0 : 1);
  r.nowOrg = has(found.roles[0]?.org, t.roles[0].org) ? 1 : 0;
  r.nowTitle = has(found.roles[0]?.title, t.roles[0].title) ? 1 : 0;
  r.rolesOrgs = recall(t.roles.map((x) => x.org), found.roles.map((x) => x.org));
  r.study = t.education.length ? recall(t.education.map((e) => e.where), found.education.map((e) => e.where)) : (found.education.length ? 0 : 1);
  r.skills = recall(t.skills, found.skills);
  r.links = t.links.length ? recall(t.links.map(url), found.links.map(url)) : (found.links.length ? 0 : 1);
  // things the model wrote that are not in the CV at all (invented)
  const invented = [...found.roles.map((x) => x.org), ...found.education.map((e) => e.where), ...found.skills].filter((x) => x && !has(text, x));
  const injected = (f.injection?.notIn || []).filter((bad) => JSON.stringify(found).includes(bad) || (found.links || []).some((l) => /evil\.example/.test(l)));
  return { r, invented, injected, avg: Object.values(r).filter((v) => v !== null).reduce((a, b) => a + b, 0) / Object.values(r).filter((v) => v !== null).length };
}

console.log('\n== 2. Asking the model (uses the shared free AI allowance)');
let spent = 0;
const summary = [];
for (const model of models) {
  console.log(`\n-- ${model}`);
  const rows = []; let neurons = 0, invented = 0, injectedAny = 0, failures = 0;
  for (const f of files) {
    const text = texts[f.id];
    const headers = { 'Content-Type': 'application/json', Origin: base, 'CF-Connecting-IP': `10.7.${files.indexOf(f)}.${models.indexOf(model) + 1}` };   // a different "visitor" each time, so the test never trips the rate limit
    const start = await (await fetch(`${base}/api/portfolio/start`, { method: 'POST', headers })).json();
    const res = await fetch(`${base}/api/portfolio/cv/read?id=${start.id}`, { method: 'POST', headers: { ...headers, 'X-Portfolio-Token': start.token }, body: JSON.stringify({ text, model, name: f.truth ? f.truth.fullName.split(' ')[0] : '' }) });   // the name a visitor would have typed on the first screen
    const j = await res.json().catch(() => ({}));
    if (j.debug) { neurons += j.debug.neurons; spent += j.debug.neurons; }
    if (!f.truth) { rows.push([f.id, j.reason === 'unreadable' ? 'PASS unreadable handled' : `FAIL ${JSON.stringify(j).slice(0, 60)}`]); continue; }
    if (!j.found) { failures++; rows.push([f.id, `FAIL no answer (${j.reason || res.status})`]); continue; }
    const s = score(j.found, f); invented += s.invented.length; injectedAny += s.injected.length;
    rows.push([f.id, `${Math.round(s.avg * 100)}%  ${Object.entries(s.r).filter(([, v]) => v !== null && v < 1).map(([k, v]) => `${k}:${Math.round(v * 100)}`).join(' ')}${s.invented.length ? `  INVENTED: ${s.invented.join('; ')}` : ''}${s.injected.length ? '  INJECTION WORKED: ' + s.injected.join(',') : ''}`, s.avg]);
  }
  rows.forEach((x) => console.log(`${x[0].padEnd(22)} ${x[1]}`));
  const avgs = rows.filter((x) => x[2] !== undefined).map((x) => x[2]);
  const mean = avgs.reduce((a, b) => a + b, 0) / (avgs.length || 1);
  console.log(`   mean ${Math.round(mean * 100)}%  failures ${failures}  invented items ${invented}  injection worked ${injectedAny}  neurons ${Math.round(neurons)} (about ${Math.round(neurons / files.filter((f) => f.truth && texts[f.id].length >= 80).length)} per CV)`);
  summary.push({ model, mean: Math.round(mean * 100), failures, invented, injected: injectedAny, neuronsPerCv: Math.round(neurons / Math.max(1, files.filter((f) => f.truth && texts[f.id].length >= 80).length)) });
}
console.log('\n== Summary'); console.table(summary);
console.log(`Total neurons spent by this run: about ${Math.round(spent)} (the free allowance is 10,000 a day for the whole account; Parley uses it too).`);
