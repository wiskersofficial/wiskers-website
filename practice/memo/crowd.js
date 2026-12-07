/* The crowd made touchable. Three things sit on top of the dots:
 *  - a card for whoever the pointer is on (their name, job, and what the sender
 *    saw them do), so the 210 dots read as people;
 *  - a live feed of invented colleagues opening, asking and answering, with the
 *    reader's own taps at the top in orange, so cause and effect are visible;
 *  - a ripple from the reader's dot when they act.
 * Everything here is invented for the picture; nothing is sent anywhere. */

const HIT = 16;
const FEED_MS = 2300;
const FEED_MAX = 5;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function mountCrowd({ field, people, content, surface, getYou, calm }) {
  const teams = content.teams;
  const blocks = content.blocks || [];
  const blockTitle = (id) => (blocks.find((b) => b.id === id) || {}).title || id;
  const answerQ = (id) => (content.answers.find((a) => a.id === id) || {}).q || id;
  const misread = (kind) => (content.check.options.find((o) => o.id === kind) || {}).misread || "misread the week 5 question";
  const worryLabel = (k) => (content.themes[k] || {}).label || k;

  const card = document.createElement("div");
  card.id = "crowdCard";
  card.hidden = true;
  const ring = document.createElement("div");
  ring.id = "crowdRing";
  ring.hidden = true;
  document.body.append(card, ring);

  /* a ticker for the invented crowd, and a trail of the reader's own taps that stays */
  const feed = document.createElement("div");
  feed.id = "feed";
  feed.setAttribute("aria-label", "What the sender sees, live");
  feed.innerHTML = '<div class="ticker"><span class="live"></span><span class="tag">Live, invented colleagues</span><span class="tick" aria-live="off"></span></div><div class="trail" aria-label="What you did"></div>';
  surface.append(feed);
  const tick = feed.querySelector(".tick");
  const trail = feed.querySelector(".trail");

  let hover = -1;
  let pinned = -1;

  function line(p) {
    const i = p.ill;
    if (!i.opened) return { head: "Has not opened it", tail: "The sender sees this person as silent." };
    if (i.correct) return { head: "Opened it, got it right", tail: "Worried most about: " + worryLabel(i.worry) + "." };
    const kind = i.wrong || "nobody";
    return { head: "Opened it, got it wrong", tail: "Seems to think " + misread(kind).replace(/^thinks /, "") + "." };
  }

  function showCard(id) {
    const p = people[id];
    const pos = field.position(id);
    const [x, y] = field.project(pos.x, pos.y);
    const you = id === getYou();
    const l = line(p);
    card.innerHTML =
      "<b>" + esc(you ? "You" : p.label) + "</b>" +
      "<span class=\"job\">" + esc(you ? "the one reading this" : p.title || teamName(p)) + "</span>" +
      (you ? "<span class=\"st\">Your taps are what the sender sees.</span>" :
        "<span class=\"st " + (p.ill.opened ? (p.ill.correct ? "ok" : "bad") : "nil") + "\">" + esc(l.head) + "</span><span class=\"tail\">" + esc(l.tail) + "</span>") +
      "<i>invented</i>";
    card.hidden = false;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const left = Math.max(8, Math.min(innerWidth - w - 8, x + 18 > innerWidth - w - 8 ? x - w - 18 : x + 18));
    const top = Math.max(8, Math.min(innerHeight - h - 8, y - h / 2));
    card.style.transform = `translate(${left.toFixed(0)}px, ${top.toFixed(0)}px)`;
    ring.hidden = false;
    ring.style.transform = `translate(${(x - 13).toFixed(1)}px, ${(y - 13).toFixed(1)}px)`;
  }

  function teamName(p) {
    return (teams[p.team] || {}).label || p.team;
  }

  function hide() {
    hover = -1;
    card.hidden = true;
    ring.hidden = true;
  }

  function nearest(clientX, clientY) {
    let best = -1;
    let bd = HIT * HIT;
    for (const p of people) {
      const pos = field.position(p.id);
      if (!pos || pos.a < 0.3) continue;
      const [x, y] = field.project(pos.x, pos.y);
      const d = (x - clientX) ** 2 + (y - clientY) ** 2;
      if (d < bd) {
        bd = d;
        best = p.id;
      }
    }
    return best;
  }

  function track() {
    if (hover >= 0) showCard(hover);
  }

  surface.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const id = nearest(e.clientX, e.clientY);
    if (id !== hover) {
      hover = id;
      if (id < 0) hide();
    }
    if (hover >= 0) showCard(hover);
  });
  surface.addEventListener("pointerleave", hide);
  surface.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    const id = nearest(e.clientX, e.clientY);
    if (id < 0) return hide();
    hover = id;
    showCard(id);
    clearTimeout(pinned);
    pinned = setTimeout(hide, 3500);
  });

  /* ---------- the feed ---------- */

  function push(html, mine) {
    if (mine) {
      const c = document.createElement("span");
      c.className = "chip-you";
      c.innerHTML = html;
      trail.append(c);
      while (trail.children.length > 4) trail.firstChild.remove();
      return;
    }
    tick.classList.remove("in");
    void tick.offsetWidth;
    tick.innerHTML = html;
    tick.classList.add("in");
  }

  const rand = (() => {
    let s = 77;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  })();
  const opened = people.filter((p) => p.ill.opened && !p.lead);
  const named = opened.filter((p) => p.name);
  let n = 0;

  function invented() {
    const pool = rand() < 0.6 && named.length ? named : opened;
    const p = pool[Math.floor(rand() * pool.length)];
    const k = n++ % 4;
    let what;
    if (k === 0) what = "opened <b>" + esc(blockTitle(blocks[Math.floor(rand() * blocks.length)].id)) + "</b>";
    else if (k === 1) what = "asked <b>" + esc(answerQ(content.answers[Math.floor(rand() * content.answers.length)].id)) + "</b>";
    else if (k === 2) what = p.ill.correct ? "answered the week 5 question <b class=\"ok\">right</b>" : "answered the week 5 question <b class=\"bad\">wrong</b>";
    else what = "spent <b>" + (20 + Math.floor(rand() * 80)) + " s</b> on the memo";
    push("<span class=\"dot\" style=\"background:" + (teams[p.team] || {}).color + "\"></span><em>" + esc(p.label) + "</em> " + what, false);
    field.pulse(p.id, 900);
  }

  let timer = 0;
  function run() {
    clearInterval(timer);
    if (calm) return;
    timer = setInterval(() => {
      if (document.hidden) return;
      invented();
    }, FEED_MS);
  }

  /* ---------- the reader's own taps ---------- */

  function ripple() {
    const you = getYou();
    if (you < 0) return;
    const pos = field.position(you);
    const [x, y] = field.project(pos.x, pos.y);
    const el = document.createElement("div");
    el.className = "ripple";
    el.style.left = x + "px";
    el.style.top = y + "px";
    document.body.append(el);
    setTimeout(() => el.remove(), 1400);
    field.pulse(you, 1000);
    /* the nearest few people in the dot's own group feel it a moment later */
    const mine = people[you];
    const near = people
      .filter((p) => p.id !== you && p.team === mine.team)
      .map((p) => {
        const q = field.position(p.id);
        return { id: p.id, d: (q.x - pos.x) ** 2 + (q.y - pos.y) ** 2 };
      })
      .sort((a, b) => a.d - b.d)
      .slice(0, 9);
    near.forEach((q, i) => setTimeout(() => field.pulse(q.id, 700), 120 + i * 90));
  }

  function mine(text) {
    push("<span class=\"dot you\"></span>You " + text, true);
    ripple();
  }

  /* what the reader did, read from the store: a new line for each new thing */
  let seen = { opened: 0, asked: 0, check: false, step: 0 };
  function onState(s) {
    if (s.opened.length > seen.opened) {
      const id = s.opened[s.opened.length - 1];
      mine("opened <b>" + esc(blockTitle(id)) + "</b>");
    }
    if (s.asked.length > seen.asked) {
      const id = s.asked[s.asked.length - 1];
      mine("asked <b>" + esc(answerQ(id)) + "</b>");
    }
    if (s.check && !seen.check) {
      mine("answered the week 5 question " + (s.check.correct ? "<b class=\"ok\">right</b>" : "<b class=\"bad\">wrong</b>"));
    }
    seen = { opened: s.opened.length, asked: s.asked.length, check: !!s.check, step: s.step };
  }

  return { track, run, onState, hide, stop: () => clearInterval(timer), push, ripple };
}
