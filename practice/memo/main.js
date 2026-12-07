import "@fontsource/dm-serif-display/latin-400.css";
import content from "./content.json";
import { people, stats, themeColour, centreOf, clusterKeys, labelAlpha, clusterOf, extent, setPortrait, rng } from "./model.js";
import { createField } from "./field.js";
import { samplePoints, spreadPoints } from "./sample.js";
import { signal } from "./signal.js";
import { createStore } from "./store.js";
import { mountReader } from "./reader.js";
import { mountBoard } from "./board.js";
import { mountLayout } from "./layout.js";
import { mountCrowd } from "./crowd.js";
import { mountPath, revealModel } from "./path.js";
import { buildReceipt, drawReceipt, downloadReceipt } from "./receipt.js";

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ST = stats();
const teams = content.teams;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sec = (ms) => Math.max(1, Math.round(ms / 1000)) + " s";
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/* the opening word: 190px serif, outlined 7px so the strokes are thick enough to hold dots, on a 1200 x 240 canvas, spread over 1.8 world units.
 * INTRO is handed to the field as it is, so a press can cut the hold to nothing. */
const MASK_W = 1200;
const MASK_H = 240;
const INTRO = { holdMs: 1200, settleMs: 900 };

/* the reader's state, held once and read by the reader pane */
const store = createStore({ rightId: content.check.options.find((o) => o.correct).id });
/* the page shows only what the current step needs: CSS reads body[data-step] */
document.body.dataset.step = String(store.get().step);
store.subscribe((s) => { document.body.dataset.step = String(s.step); });
window.__memo = {
  get state() {
    return store.get();
  },
  get step() {
    return store.get().step;
  },
  get badge() {
    const b = document.querySelector("#viewBar .badge-plus");
    return b && !b.hidden ? b.textContent : "";
  },
  intro: "idle"
};

/* two screens, each in its own frame, each switched on or off from the bar at the top */
mountLayout(content, store);
$("turnTitle").textContent = content.ui.turnTitle;
$("turnBody").textContent = content.ui.turnBody;

/* every telemetry signal, plus the store event behind it */
function emit(kind, id, value = null) {
  signal(kind, id, value);
  if (kind === "dive" && typeof id === "string" && id.startsWith("part-")) {
    store.emit({ kind: "dive", id: id.slice("part-".length) });
  } else if (kind === "dive" && typeof id === "string" && id.startsWith("answer-")) {
    store.emit({ kind: "choice", id: "ask", value: id.slice("answer-".length) });
  } else if (kind === "end" && id === "check") {
    store.emit({ kind: "choice", id: "check", value: String(value).replace(/ (correct|wrong)$/, "") });
  } else if (kind === "step" && id === "time") {
    const i = content.stops.findIndex((s) => s.id === value);
    if (i >= 0) store.emit({ kind: "tune", id: "timeline", value: i });
  } else if (kind === "choice" && (id === "role" || id === "manager")) {
    store.emit({ kind: "choice", id, value });
  }
}

/* radius of each cluster's label offset, in world units */
const RADIUS = { sales: 0.26, support: 0.23, success: 0.19, care: 0.31, platform: 0.25, reports: 0.09, other: 0.27 };

/* what this reader has done, kept in the page and nowhere else */
const S = {
  role: null,
  manager: false,
  you: -1,
  t: 0,
  focus: false,
  open: null,
  openAt: 0,
  block: null,
  blockAt: 0,
  partMs: {},
  seen: new Set(),
  answers: [],
  wonder: "",
  check: null,
  lens: "understood"
};

let field = null;
let reader = null;
let board = null;
let path = null;
let tween = null;
let playing = false;
let started = false;
let lastStop = "";
let introPlaying = false;
let introStarted = false;
let holding = false;
let crowd = null;

/* ---------- field ---------- */

function frame() {
  const [w] = field.size;
  if (!w) return;
  /* the opening is over once the last dot has settled into its team */
  if (introStarted && !field.assembling) {
    introStarted = false;
    introPlaying = false;
    window.__memo.intro = "done";
  }
  const stop = S.t < 0.5 ? 0 : S.t < 1.5 ? 1 : 2;
  syncManager(stop);
  if (!introPlaying) placeLabels(stop);
  if (crowd) crowd.track();
  updateCaption(stop);
  $("slider").style.setProperty("--fill", (S.t / 2) * 100 + "%");
  document.querySelectorAll("#stops button").forEach((b, i) => b.classList.toggle("on", i === stop));
}

function syncManager(stop) {
  if (S.you < 0) return;
  const m = people[S.you].mgr[stop];
  field.setManager(S.open === "me" || !$("board").hidden || S.focus ? m : -1);
}

const labelEls = {};
function buildLabels() {
  for (const key of clusterKeys) {
    const el = document.createElement("div");
    el.className = "lab";
    el.style.color = teams[key].color;
    labelEls[key] = el;
    $("labels").append(el);
  }
  const you = document.createElement("div");
  you.className = "lab you";
  you.textContent = "you";
  you.hidden = true;
  labelEls.you = you;
  $("labels").append(you);
}

let labelText = {};
function counts(stopIdx) {
  const c = {};
  for (const p of people) {
    const k = clusterOf(p, stopIdx);
    if (k !== "gone") c[k] = (c[k] || 0) + 1;
  }
  return c;
}
const COUNTS = [counts(0), counts(1), counts(2)];

function setLabelText(stop) {
  const n = COUNTS[stop];
  for (const key of clusterKeys) {
    const extra = labelText[key] != null ? labelText[key] : n[key] != null ? n[key] + " people" : "";
    const html = esc(teams[key].label) + (extra ? "<small>" + esc(extra) + "</small>" : "");
    if (labelEls[key].dataset.html !== html) {
      labelEls[key].dataset.html = html;
      labelEls[key].innerHTML = html;
    }
  }
}

function placeLabels(stop) {
  const dim = S.focus && smallScreen() ? 0.0 : 1;
  setLabelText(stop);
  for (const key of clusterKeys) {
    const c = centreOf(key);
    const [x, y] = field.project(c[0], c[1] + RADIUS[key] + 0.09);
    const a = labelAlpha(key, S.t) * dim;
    const el = labelEls[key];
    el.style.opacity = a.toFixed(2);
    el.style.transform = `translate(${(x - el.offsetWidth / 2).toFixed(1)}px, ${(y - el.offsetHeight).toFixed(1)}px)`;
  }
  if (S.you >= 0) {
    const p = field.position(S.you);
    const [x, y] = field.project(p.x, p.y);
    const el = labelEls.you;
    el.hidden = false;
    el.style.transform = `translate(${(x - el.offsetWidth / 2).toFixed(1)}px, ${(y + 14).toFixed(1)}px)`;
  }
}

/* the dots live in the sender's frame after the memo opens: before that, the whole window */
function fieldBox() {
  if (!started) return { x0: 8, x1: innerWidth - 8, y0: 8, y1: innerHeight - 8 };
  const r = $("sendField").getBoundingClientRect();
  /* the field runs under the glass bars above and below it: aim the camera at the free band */
  const feed = document.getElementById("feed");
  const top = Math.max($("board").getBoundingClientRect().bottom, feed ? feed.getBoundingClientRect().bottom : 0) + (smallScreen() ? 10 : 34);
  const low = $("fieldBar").getBoundingClientRect().top;
  return { x0: r.left, x1: r.right - 28, y0: Math.min(top, r.bottom - 120), y1: Math.max(low, top + 120) };
}

/* a small sender screen (a phone on its side) leans in on your group instead of showing everyone */
function smallScreen() {
  const r = $("senderFrame").getBoundingClientRect();
  return r.width < 600 || r.height < 420;
}

/* the screen's own backdrop and the canvas clip follow the sender frame, so the dots never spill onto the desk */
function frameScreen() {
  const root = document.documentElement.style;
  if (!started) {
    ["sx", "sy", "sw", "sh", "sr"].forEach((k) => root.removeProperty("--" + k));
    return;
  }
  const r = $("senderFrame").getBoundingClientRect();
  root.setProperty("--sx", r.left + "px");
  root.setProperty("--sy", r.top + "px");
  root.setProperty("--sw", r.width + "px");
  root.setProperty("--sh", r.height + "px");
  root.setProperty("--sr", getComputedStyle($("senderFrame")).borderTopLeftRadius);
}

/* the dots arrange themselves for the shape of the screen they are on */
function fitShape() {
  const r = started ? $("senderFrame").getBoundingClientRect() : { width: innerWidth, height: innerHeight };
  if (r.width < 1) return;
  if (setPortrait(r.width < r.height * 0.9) && S.you >= 0) pickYou();
}

function applyView(instant) {
  frameScreen();
  fitShape();
  const box = fieldBox();
  /* a collapsed pane has no box to give the camera; keep the last one */
  if (box.x1 - box.x0 < 1 || box.y1 - box.y0 < 1) return;
  const me = S.focus && S.you >= 0;
  /* a laptop has room for the whole company: keep it all in frame and only dim everyone but you.
   * a phone leans in on your group instead */
  const lean = me && smallScreen();
  const ex = extent();
  const v = { ...box, zoom: lean ? 1.2 : 1, ew: ex.w, eh: ex.h };
  if (!lean) {
    v.cx = 0;
    v.cy = ex.cy;
  }
  field.setView(v, instant);
  field.follow(lean ? S.you : null);
  field.dim(me ? 0.65 : 0);
}

/* ---------- the opening: the dots spell the company name ---------- */

/* the word is drawn once into an offscreen canvas and sampled, so every dot has
 * a letter of it to start from */
function wordPoints() {
  const cv = document.createElement("canvas");
  cv.width = MASK_W;
  cv.height = MASK_H;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.font = "190px 'DM Serif Display'";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#fff";
  ctx.strokeText(content.company.name.toUpperCase(), MASK_W / 2, MASK_H / 2);
  ctx.fillText(content.company.name.toUpperCase(), MASK_W / 2, MASK_H / 2);
  const px = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
  const alpha = new Uint8Array(MASK_W * MASK_H);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = px[i * 4 + 3];
  return spreadPoints(samplePoints(alpha, MASK_W, MASK_H, people.length, rng(210)), alpha, MASK_W, MASK_H, 16, 24).map(([fx, fy]) => [
    (fx - 0.5) * 1.8,
    (0.5 - fy) * 1.8 * (MASK_H / MASK_W) + 0.07
  ]);
}

/* the card waits behind the word: it rises into place when the hold ends */
function endHold() {
  holding = false;
  if ($("intro").hidden) $("intro").hidden = false;
}

function skipHold() {
  if (!holding) return;
  INTRO.holdMs = 0;
  endHold();
}

async function playIntro() {
  if (calm || matchMedia("(hover: none)").matches) {
    window.__memo.intro = "skipped";
    return;
  }
  window.__memo.intro = "playing";
  introPlaying = true;
  $("intro").hidden = true;
  let points = null;
  try {
    await document.fonts.load("190px 'DM Serif Display'");
    points = wordPoints();
  } catch (err) {
    points = null;
  }
  /* no mask, no word: the card simply appears as it always did */
  if (!points) {
    window.__memo.intro = "skipped";
    introPlaying = false;
    endHold();
    return;
  }
  introStarted = true;
  holding = INTRO.holdMs > 0;
  field.assemble(points, INTRO);
  setTimeout(endHold, INTRO.holdMs);
}

/* a dot flashes when the reader's own count of parts or answers moves */
function watchParts() {
  let prev = store.get();
  store.subscribe((s) => {
    const moved = s.opened.length !== prev.opened.length || s.asked.length !== prev.asked.length || s.check !== prev.check;
    prev = s;
    if (moved && S.you >= 0) field.pulse(S.you);
  });
}

/* ---------- timeline ---------- */

function setT(t) {
  S.t = t;
  field.setTime(t);
  $("slider").value = t;
}

function stopTween() {
  tween = null;
}

function animateTo(to, ms = 800) {
  stopTween();
  const from = S.t;
  const t0 = performance.now();
  const mine = {};
  tween = mine;
  return new Promise((resolve) => {
    function step(now) {
      if (tween !== mine) return resolve(false);
      const k = Math.min(1, (now - t0) / (calm ? 1 : ms));
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      setT(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
      else {
        tween = null;
        resolve(true);
      }
    }
    requestAnimationFrame(step);
  });
}

function rested() {
  const i = Math.round(S.t);
  const id = content.stops[i].id;
  if (id !== lastStop) {
    lastStop = id;
    emit("step", "time", id);
  }
}

async function goStop(i, ms) {
  stopPlay();
  const ok = await animateTo(i, ms);
  if (ok) rested();
}

function stopPlay() {
  playing = false;
  $("play").classList.remove("on");
}

async function play() {
  if (playing) return stopPlay();
  playing = true;
  $("play").classList.add("on");
  emit("beat", "play");
  if (S.t > 1.9) setT(0);
  if (S.t < 0.99) {
    if (!(await animateTo(1, (1 - S.t) * 3400 + 400)) || !playing) return stopPlay();
    rested();
    await sleep(1600);
    if (!playing) return stopPlay();
  }
  if (await animateTo(2, (2 - S.t) * 3400 + 400)) rested();
  stopPlay();
}

function updateCaption(stop) {
  const text = content.stops[stop].caption;
  const el = $("caption");
  if (el.dataset.stop !== String(stop)) {
    el.dataset.stop = String(stop);
    el.textContent = text;
  }
}

/* ---------- the sheet, a block in the reader ---------- */

function openSheet(id, kicker, title, html) {
  closeSheet(true);
  S.open = id;
  S.openAt = performance.now();
  $("sheetKicker").textContent = kicker;
  $("sheetTitle").textContent = title;
  $("sheetBody").innerHTML = html;
  $("sheet").hidden = false;
  $("sheet").scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  S.focus = id === "me";
  applyView();
}

function closeSheet(quiet) {
  if (!S.open) return;
  const ms = performance.now() - S.openAt;
  S.partMs[S.open] = (S.partMs[S.open] || 0) + ms;
  emit("look", S.open, Math.round(ms));
  S.open = null;
  $("sheet").hidden = true;
  S.focus = false;
  if (!quiet) applyView();
}

function openAnswer(a, chip) {
  stopPlay();
  emit("dive", "answer-" + a.id, a.answered === false ? "unanswered" : "answered");
  S.answers.push({ id: a.id, q: a.q, theme: a.theme, answered: a.answered !== false });
  S.seen.add("answer-" + a.id);
  chip.classList.add("seen");
  const html = (a.answered === false ? `<span class="badge">The memo does not answer this. Flagged to the sender.</span>` : "") + `<p>${esc(a.a)}</p>`;
  openSheet("answer-" + a.id, "You asked", a.q, html);
}

function openCheck() {
  stopPlay();
  emit("dive", "check");
  const c = content.check;
  const html =
    `<p>${esc(c.q)}</p>` +
    c.options.map((o) => `<button class="opt" type="button" data-id="${o.id}">${esc(o.label)}</button>`).join("") +
    `<div id="verdict"></div>`;
  openSheet("check", "One question", "Did it land?", html);
  $("sheetBody").querySelectorAll(".opt").forEach((b) => b.addEventListener("click", () => answerCheck(b.dataset.id)));
  if (S.check) answerCheck(S.check.id, true);
}

function answerCheck(id, again) {
  const c = content.check;
  const opt = c.options.find((o) => o.id === id);
  const right = !!opt.correct;
  if (!again) {
    S.check = { id, right, label: opt.label, misread: opt.misread || null };
    emit("end", "check", id + (right ? " correct" : " wrong"));
  }
  $("sheetBody").querySelectorAll(".opt").forEach((b) => {
    b.disabled = true;
    const o = c.options.find((x) => x.id === b.dataset.id);
    if (o.correct) b.classList.add("right");
    else if (b.dataset.id === id) b.classList.add("wrong");
  });
  $("verdict").innerHTML = `<p>${esc(right ? c.right : c.wrong)}</p><button class="primary" id="seeBoard" type="button">See what the sender sees</button>`;
  $("seeBoard").addEventListener("click", () => openBoard());
}

/* ---------- the sender's board ---------- */

const LENSES = [
  { id: "understood", label: "Understood" },
  { id: "worry", label: "Worries" },
  { id: "managers", label: "Managers" }
];

function lensColours(lens) {
  const grey = [0.35, 0.4, 0.5, 0.55];
  return people.map((p) => {
    if (lens === "understood") {
      if (!p.ill.opened) return grey;
      return p.ill.correct ? [0.37, 0.94, 0.69, 0.95] : [1, 0.42, 0.42, 0.95];
    }
    if (lens === "worry") return [...themeColour[p.ill.worry], 0.95];
    if (!p.lead) return [0.35, 0.4, 0.5, 0.22];
    return p.ill.ready ? [0.37, 0.94, 0.69, 1] : [1, 0.42, 0.42, 1];
  });
}

function legend(lens) {
  const sw = (c, t) => `<span><i style="background:${c}"></i>${esc(t)}</span>`;
  if (lens === "understood") return sw("#5ef0b0", "Chose the right owner") + sw("#ff6b6b", "Chose a wrong one") + sw("#59647a", "Never opened it");
  if (lens === "worry") return Object.values(content.themes).map((t) => sw(t.color, t.label)).join("");
  return sw("#5ef0b0", "Manager, ready") + sw("#ff6b6b", "Manager, not ready") + sw("#59647a", "Everyone else");
}

function clusterStats(key) {
  const m = people.filter((p) => clusterOf(p, 1) === key);
  const opened = m.filter((p) => p.ill.opened);
  const wrong = opened.filter((p) => !p.ill.correct);
  const themes = {};
  m.forEach((p) => (themes[p.ill.worry] = (themes[p.ill.worry] || 0) + 1));
  const top = Object.entries(themes).sort((a, b) => b[1] - a[1])[0];
  const leads = m.filter((p) => p.lead);
  return { n: m.length, wrong: pct(wrong.length, opened.length), top: top ? content.themes[top[0]].label : "", notReady: leads.filter((p) => !p.ill.ready).length, leads: leads.length };
}

function applyLens(lens, quiet) {
  S.lens = lens;
  const cols = lensColours(lens);
  if (S.you >= 0) {
    const mine = yourColour(lens);
    if (mine) cols[S.you] = mine;
  }
  field.setColours(cols);
  labelText = {};
  for (const key of ["sales", "care", "platform", "reports", "other"]) {
    const c = clusterStats(key);
    labelText[key] = lens === "understood" ? `${c.wrong}% misread` : lens === "worry" ? c.top : c.leads ? `${c.notReady} of ${c.leads} not ready` : "";
  }
  labelText.support = null;
  labelText.success = null;
  $("legend").innerHTML = legend(lens);
  document.querySelectorAll("#lens .chip").forEach((c) => c.classList.toggle("on", c.dataset.id === lens));
  /* the sender's side now opens with the memo, so it colours the dots without the reader tuning anything */
  if (!quiet) emit("tune", "lens", lens);
}

function yourColour(lens) {
  if (lens === "understood" && S.check) return S.check.right ? [0.37, 0.94, 0.69, 1] : [1, 0.42, 0.42, 1];
  if (lens === "worry" && S.answers.length) return [...themeColour[S.answers[0].theme], 1];
  if (lens === "managers" && S.manager) {
    const ready = S.seen.has("part-next") && S.answers.some((a) => a.id === "customers");
    return ready ? [0.37, 0.94, 0.69, 1] : [1, 0.42, 0.42, 1];
  }
  return null;
}

function insights() {
  const roleLabel = content.roles.find((r) => r.id === S.role).label;
  const meMs = S.partMs.me || 0;
  const out = [];

  /* 1 */
  let you;
  if (!S.check) you = "You have not taken the check yet, so the sender could not tell. That is the usual state: most readers never say.";
  else if (S.check.right && meMs >= 3000) you = `You spent ${sec(meMs)} on your part and chose the right owner. Clear.`;
  else if (S.check.right) you = `You chose the right owner but barely opened your part (${meMs ? sec(meMs) : "skipped"}). The sender cannot tell prior knowledge from a good guess.`;
  else you = `You ${meMs ? "read your part for " + sec(meMs) : "skipped your part"} and chose "${S.check.label}". That is a gap.`;
  out.push({
    h: "Who still cannot say what changes for them",
    you,
    co: `${ST.wrong} of the ${ST.opened} who opened it chose the wrong owner (${pct(ST.wrong, ST.opened)}%). ${ST.total - ST.opened} never opened it at all.`,
    act: "A manager follow-up this week with those people."
  });

  /* 2 */
  const gaps = S.answers.filter((a) => !a.answered);
  const lines = [];
  if (gaps.length) lines.push("You asked " + [...new Set(gaps.map((g) => `"${g.q}"`))].join(" and ") + ". The memo does not say.");
  if (S.wonder) lines.push(`You wrote: "${S.wonder}".`);
  out.push({
    h: "The question the memo did not answer",
    you: lines.length ? lines.join(" ") : "You have not hit a gap yet. Try \"Will there be more changes?\" under Ask.",
    co: `${Math.round(ST.total * 0.16)} people asked whether more changes are coming. ${Math.round(ST.total * 0.1)} asked what happens to the Head of Support.`,
    act: "Answer both in a short note or at the next town hall."
  });

  /* 3 */
  const team = content.roles.find((r) => r.id === S.role).team;
  const first = S.answers[0];
  const themes = ST.byTheme[team] || {};
  const top = Object.entries(themes).sort((a, b) => b[1] - a[1])[0];
  const teamN = Object.values(themes).reduce((a, b) => a + b, 0);
  out.push({
    h: "What each team is worried about",
    you: first ? `Your first question was "${first.q}", which reads as: ${content.themes[first.theme].label.toLowerCase()}.` : "You have not asked anything yet. The first thing someone taps is the signal.",
    co: top ? `In ${teams[team].label}, ${pct(top[1], teamN)}% led with ${content.themes[top[0]].label.toLowerCase()}.` : "",
    act: top ? `Open the next message to ${teams[team].label} with ${content.themes[top[0]].label.toLowerCase()}.` : "Lead each team's message with its own worry."
  });

  /* 4 */
  let mine;
  if (S.manager) {
    const ready = S.seen.has("part-next") && S.answers.some((a) => a.id === "customers");
    mine = ready ? `As a manager you opened both "what to do next" and "what do I tell customers". Ready.` : `As a manager you have not opened both "what to do next" and "what do I tell customers". Your team will ask before you can answer.`;
  } else mine = `You are reading as ${roleLabel}, not as a manager. Switch on "Read as a manager" above to see how readiness reads.`;
  out.push({
    h: "Which managers are not ready",
    you: mine,
    co: `${ST.managersNotReady} of ${ST.managers} managers never opened what to tell customers.`,
    act: "Brief those managers before their teams ask them."
  });

  /* 5 */
  const kinds = Object.entries(ST.byKind).sort((a, b) => b[1] - a[1]);
  const label = (k) => content.check.options.find((o) => o.id === k).misread;
  out.push({
    h: "Where the message got distorted",
    you: !S.check ? "No check yet, so no reading to compare." : S.check.right ? "You read it as it was meant." : `You read it as: "${S.check.misread}".`,
    co: kinds.length ? `The most common misreading: "${label(kinds[0][0])}" (${kinds[0][1]} people), then "${label(kinds[1] ? kinds[1][0] : kinds[0][0])}"${kinds[1] ? ` (${kinds[1][1]})` : ""}.` : "",
    act: "Send one short correction aimed at that misreading, within days."
  });
  return out;
}

function renderInsights() {
  $("insights").innerHTML = insights()
    .map((r, i) => `<div class="ins"><h3><span>${i + 1}</span>${esc(r.h)}</h3><p class="you">${esc(r.you)}</p>${r.co ? `<p class="co">${esc(r.co)}</p>` : ""}<p class="act">${esc(r.act)}</p></div>`)
    .join("");
}

function showBoard() {
  $("board").hidden = false;
  $("viewSwitch").hidden = false;
  $("mgrBox").checked = S.manager;
  applyLens(S.lens, true);
  renderInsights();
}

function openBoard() {
  if (!started) return;
  stopPlay();
  closeSheet(true);
  emit("dive", "sender-view");
  S.boardAt = performance.now();
  showBoard();
  $("insightsBox").open = true;
  S.focus = false;
  applyView();
  if (S.t < 0.99 || S.t > 1.01) animateTo(1, 900);
}

/* the sender's side is always on screen now; closing it closes its details */
function closeBoard(quiet) {
  if (!started || $("board").hidden) return;
  emit("look", "sender-view", Math.round(performance.now() - S.boardAt));
  $("insightsBox").open = false;
  if (!quiet) applyView();
}

/* ---------- the guided path ---------- */

/* five steps, each one moving the reader's own side of the page: the bar is a
 * route through the memo, not a tour of it */
function onStep(step) {
  emit("step", "path", step);
  if (step !== 5) hideReveal();
  if (step === 1) {
    S.focus = false;
    applyView();
    $("reader").scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  } else if (step === 2) {
    /* the manager line only shows while the reader's own dot is in focus */
    S.focus = true;
    applyView();
    goStop(1, 1100);
  } else if (step === 3) {
    const row = $("asksRow");
    row.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    row.classList.add("attention");
    setTimeout(() => row.classList.remove("attention"), 1200);
  } else if (step === 4) {
    openCheck();
  } else if (step === 5) {
    showReveal();
  }
}

/* the sheet was on screen behind the reveal: put it back as it was on the way out */
let sheetWasHidden = true;

function hideReveal() {
  if ($("reveal").hidden) return;
  $("reveal").hidden = true;
  $("sheet").hidden = sheetWasHidden;
}

function showReveal() {
  stopPlay();
  const el = $("reveal");
  sheetWasHidden = $("sheet").hidden;
  closeSheet(true);
  $("sheet").hidden = true;
  const model = revealModel(store.get(), content, ST);
  el.textContent = "";
  const head = document.createElement("h2");
  head.textContent = content.path[4].label;
  const got = document.createElement("p");
  got.textContent = model.got;
  el.append(head, got);
  if (model.misread !== null) {
    const misread = document.createElement("p");
    misread.className = "misread";
    misread.textContent = model.misread;
    el.append(misread);
  }
  model.lines.forEach((text, i) => {
    const p = document.createElement("p");
    if (i > 0) p.className = "fine";
    p.textContent = text;
    el.append(p);
  });
  const canvas = document.createElement("canvas");
  canvas.id = "receiptPreview";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "receiptBtn";
  btn.className = "primary";
  btn.textContent = content.ui.receiptButton;
  btn.addEventListener("click", () => {
    downloadReceipt(canvas, content.ui.receiptFile);
    emit("beat", "receipt");
  });
  el.append(canvas, btn);
  el.hidden = false;
  el.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  drawPreview(canvas);
}

/* the receipt keeps its own 1080 x 1350 and the stylesheet shrinks it, so every
 * width the layout asks for is measured in the real serif face */
async function drawPreview(canvas) {
  try {
    await document.fonts.load("56px 'DM Serif Display'");
  } catch (err) {
    /* the fallback face still lays the receipt out */
  }
  const scratch = document.createElement("canvas").getContext("2d");
  const measure = (text, font) => {
    scratch.font = font;
    return scratch.measureText(text).width;
  };
  drawReceipt(canvas, buildReceipt(store.get(), content, ST, measure));
}

/* ---------- people ---------- */

function pickYou() {
  const role = content.roles.find((r) => r.id === S.role);
  let pool = people.filter((p) => p.team === role.team && !p.head && !p.dana && !p.onboarding);
  pool = S.manager ? pool.filter((p) => p.lead) : pool.filter((p) => !p.lead);
  S.you = pool[Math.floor(pool.length * 0.37)].id;
  const stop = S.t < 0.5 ? 0 : S.t < 1.5 ? 1 : 2;
  field.setYou(S.you, people[S.you].mgr[stop]);
}

/* ---------- start ---------- */

function buildUI() {
  { const mt = document.querySelector(".memo-title"); mt.classList.add("wk-title"); window.wkTitle(mt, content.title); }

  const roles = $("roles");
  content.roles.forEach((r) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = r.label;
    b.dataset.id = r.id;
    b.addEventListener("click", () => {
      S.role = r.id;
      roles.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      $("go").disabled = false;
    });
    roles.append(b);
  });

  const asks = $("asks");
  content.answers.forEach((a) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = a.q;
    b.addEventListener("click", () => openAnswer(a, b));
    asks.append(b);
  });

  const stops = $("stops");
  content.stops.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = s.label;
    b.style.left = i * 50 + "%";
    b.addEventListener("click", () => goStop(i, 1100));
    stops.append(b);
  });

  const lens = $("lens");
  LENSES.forEach((l) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.dataset.id = l.id;
    b.textContent = l.label;
    b.addEventListener("click", () => applyLens(l.id));
    lens.append(b);
  });
}

/* the paper reader takes over from the old part chips: one open block at a time */
function mountPaper() {
  if (reader) return;
  reader = mountReader($("reader"), store, content, {
    onOpen(id) {
      stopPlay();
      if (S.block && S.block !== id) {
        const ms = performance.now() - S.blockAt;
        S.partMs[S.block] = (S.partMs[S.block] || 0) + ms;
        emit("look", "part-" + S.block, Math.round(ms));
      }
      emit("dive", "part-" + id);
      S.seen.add("part-" + id);
      S.block = id;
      S.blockAt = performance.now();
      if ((id === "me" || id === "what") && S.t < 0.9) animateTo(1, 1400);
      S.focus = id === "me";
      applyView();
    },
    onStop(i) {
      goStop(i, 900);
    }
  });
}

/* the four numbers at the top of the sender's pane follow the reader's own taps */
function mountBoardPane() {
  if (board) return;
  $("board").querySelector(".kicker").textContent = content.board.kicker;
  $("boardTitle").textContent = content.board.title;
  board = mountBoard($("board"), store, () => ST, content);
}

function mountPathPane() {
  if (path) return;
  path = mountPath($("reader"), store, content, { onStep });
}

function start() {
  S.manager = $("introMgr").checked;
  emit("choice", "role", S.role);
  emit("choice", "manager", S.manager);
  pickYou();
  started = true;
  document.body.classList.add("started");
  S.boardAt = performance.now();
  $("intro").hidden = true;
  $("stage").hidden = false;
  showBoard();
  mountBoardPane();
  mountPaper();
  mountPathPane();
  crowd = mountCrowd({ field, people, content, surface: $("sendField"), getYou: () => S.you, calm });
  crowd.onState(store.get());
  store.subscribe((st) => crowd.onState(st));
  crowd.run();
  S.focus = true;
  applyView();
  setTimeout(() => {
    if (!S.open) {
      S.focus = false;
      applyView();
    }
  }, calm ? 600 : 1800);
  /* the path starts as soon as the memo is open, and the bar brings the route */
  store.emit({ kind: "step", id: "path", value: 1 });
  emit("step", "path", 1);
}

function wire() {
  $("go").addEventListener("click", start);
  $("sheetClose").addEventListener("click", () => {
    closeSheet();
    applyView();
  });
  $("boardClose").addEventListener("click", () => {
    closeBoard();
    applyView();
  });
  $("viewSwitch").addEventListener("click", () => {
    $("insightsBox").open = !$("insightsBox").open;
  });
  $("insightsBox").addEventListener("toggle", () => {
    const on = $("insightsBox").open;
    $("viewSwitch").classList.toggle("on", on);
    $("viewSwitch").setAttribute("aria-expanded", String(on));
  });
  $("checkBtn").addEventListener("click", () => (S.open === "check" ? (closeSheet(), applyView()) : openCheck()));
  $("play").addEventListener("click", play);
  $("slider").addEventListener("input", (e) => {
    stopTween();
    stopPlay();
    setT(+e.target.value);
  });
  $("slider").addEventListener("change", () => goStop(Math.round(S.t), 320));
  $("mgrBox").addEventListener("change", (e) => {
    S.manager = e.target.checked;
    pickYou();
    applyLens(S.lens);
    renderInsights();
    emit("choice", "manager", S.manager);
  });
  /* the reader closes its open block when its head is clicked again: record the time spent */
  $("reader").addEventListener("click", (e) => {
    const head = e.target.closest(".block-head");
    if (!head || head.getAttribute("aria-expanded") !== "false" || !S.block) return;
    const ms = performance.now() - S.blockAt;
    S.partMs[S.block] = (S.partMs[S.block] || 0) + ms;
    emit("look", "part-" + S.block, Math.round(ms));
    S.block = null;
  });
  $("reader").addEventListener("input", (e) => {
    if (e.target.id === "wonder") S.wonder = e.target.value.trim();
  });
  $("reader").addEventListener("change", (e) => {
    if (e.target.id === "wonder") emit("choice", "wonder", S.wonder.length + " chars");
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if ($("insightsBox").open) closeBoard();
      closeSheet();
      applyView();
    }
  });
  window.addEventListener("resize", () => applyView(true));
  /* the dots follow the sender's frame: it grows, shrinks and disappears as the screens are switched */
  new ResizeObserver(() => applyView(true)).observe($("senderFrame"));
  new ResizeObserver(() => applyView(true)).observe($("sendField"));
  /* the picture leans a little towards the pointer, on a mouse and never in calm */
  if (!calm && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    window.addEventListener("pointermove", (e) => {
      field.setTilt((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    });
    document.addEventListener("pointerleave", () => field.setTilt(0, 0), true);
  }
  /* a press or a key ends the word's hold at once */
  window.addEventListener("keydown", skipHold);
  window.addEventListener("pointerdown", skipHold);
}

fitShape();
buildUI();
buildLabels();
field = createField($("gl"), { people, calm, onFrame: frame });
if (!field) {
  $("nogl").hidden = false;
  $("nogltext").textContent = content.memo;
  $("intro").hidden = true;
} else {
  wire();
  applyView(true);
  watchParts();
  playIntro();
}
