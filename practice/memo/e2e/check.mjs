#!/usr/bin/env node
// Browser checks for the memo wisker: console errors, sideways overflow, text overlaps, tap-target size,
// serif headings, data loaded, network requests, and a screenshot at each size.
// Run it against the preview or the live page:
//   node practice/memo/e2e/check.mjs --url=http://127.0.0.1:4173/practice/memo/
//   node practice/memo/e2e/check.mjs                      (the live page)
// Exits 1 if a hard check fails. Chrome cannot start inside the Claude sandbox, so run it outside.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const url = args.url || "https://wiskers.click/practice/memo/";
const shots = path.resolve(args.shots || "practice/memo/e2e/shots");
const channel = args.channel ?? "chrome";
const sizes = [
  { name: "laptop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "phone", width: 375, height: 812 }
];
fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ channel: channel || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
for (const s of sizes) {
  const page = await browser.newPage({ viewport: { width: s.width, height: s.height } });
  const errors = [];
  const requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("request", (r) => requests.push({ url: r.url(), method: r.method() }));
  const failed = [];
  let bytes = 0;
  page.on("response", async (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    try { bytes += (await r.body()).length; } catch (_) { /* redirects have no body */ }
  });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(shots, `${s.name}-1-intro.png`) });
  await page.locator("#roles button").nth(2).click();
  await page.locator("#go").click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(shots, `${s.name}-2-read.png`) });
  const m = await page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.opacity > 0.2 && !el.hidden; };
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, t: (el.textContent || "").trim().slice(0, 24) }; };
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const labs = [...document.querySelectorAll(".lab")].filter((e) => vis(e) && e.textContent.trim()).map(box);
    const ui = [...document.querySelectorAll("#top, #parts, #parts .chip, #stage button, #asks button, #viewSwitch")].filter(vis).map(box);
    const overlaps = [];
    for (let i = 0; i < labs.length; i++) {
      for (let j = i + 1; j < labs.length; j++) if (hit(labs[i], labs[j])) overlaps.push([labs[i].t, labs[j].t]);
      for (const c of ui) if (hit(labs[i], c)) overlaps.push([labs[i].t, "UI:" + c.t]);
    }
    const small = [...document.querySelectorAll("button, [role=button], input[type=range]")].filter(vis).map(box).filter((b) => b.h < 44 || b.w < 44).map((b) => b.t || "(icon)");
    const serif = [...document.querySelectorAll("h1,h2,.kicker,#caption")].some((e) => { const f = getComputedStyle(e).fontFamily; return /serif/i.test(f) && !/sans/i.test(f); });
    return { overflowX: document.documentElement.scrollWidth > window.innerWidth, labels: labs.length, overlaps, smallTargets: small.length, smallTargetNames: small.slice(0, 8), serifInUse: serif };
  });
  const own = new URL(url).origin;
  const offsite = requests.filter((r) => new URL(r.url).origin !== own && !r.url.startsWith("data:"));
  const posts = requests.filter((r) => r.method === "POST");
  results.push({ size: s.name, kb: Math.round(bytes / 1024), errors: errors.length, errorText: errors.slice(0, 3), failed, offsiteRequests: offsite.length, posts: posts.length, ...m });
  await page.close();
}
await browser.close();

for (const r of results) {
  console.log(`${r.size}: kb=${r.kb} errors=${r.errors} overflowX=${r.overflowX} overlaps=${r.overlaps.length} smallTargets=${r.smallTargets} serif=${r.serifInUse} offsite=${r.offsiteRequests} posts=${r.posts}`);
  for (const t of r.errorText) console.log("  error: " + t.slice(0, 160));
  for (const f of r.failed) console.log("  failed request: " + f);
  for (const o of r.overlaps) console.log("  overlap: " + o.join("  <->  "));
}
fs.writeFileSync(path.join(shots, "check.json"), JSON.stringify(results, null, 1));
// Hard checks only: things v1 already satisfies. The softer ones (tap targets, serif) become hard as the packets land.
const hard = results.filter((r) => r.overflowX || r.offsiteRequests || r.posts);
if (hard.length) { console.log("FAIL: " + hard.map((r) => r.size).join(", ")); process.exit(1); }
console.log("PASS (hard checks). Screenshots in " + path.relative(process.cwd(), shots));
