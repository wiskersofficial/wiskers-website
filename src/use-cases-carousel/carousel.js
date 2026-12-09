// Use-case carousel: seven cards on a 3D ring. Drag or flick it (GSAP Draggable with inertia, snapping to a card),
// tap a card, use the arrows, dots or keyboard. The use cases come from the same data as /use-cases/.
import gsap from 'gsap';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';
import data from '../stack/stack-data.json';

gsap.registerPlugin(Draggable, InertiaPlugin);

// Where each use case's try-it demo lives. Anything not listed here uses its first example in stack-data.json.
const DEMOS = {
  // Dogfood 1 (Square Lead Vibe), our own "find your lead moment" game, stands in until there is a call-specific demo.
  'live-call': { label: 'Try the lead-moment game', href: '/leadgen/#v6-examples' },
  events: { label: 'See how stalls work', href: '/events/', internal: true },
};
// The phone on the Events card shows a different slice from the one used for Stories, swiped.
const EVENTS_SLICE = '/bagel/MSW26NO05002/index.html';
const TONES = ['coral', 'blue', 'green', 'paper', 'coral', 'blue', 'green'];
const AUTO_MS = 5500;

const ICONS = {
  memos: '<rect x="24" y="12" width="48" height="62" rx="7"/><path d="M33 28h30M33 39h30M33 50h17"/><rect x="31" y="60" width="34" height="24" rx="6" fill="currentColor" fill-opacity=".16"/>',
  training: '<path d="M22 38h44v16a18 18 0 0 1-18 18h-8a18 18 0 0 1-18-18z"/><path d="M66 43h5a8 8 0 0 1 0 16h-5"/><path d="M34 22c-3 4 3 7 0 11M46 20c-3 4 3 7 0 11M58 22c-3 4 3 7 0 11"/><path d="M33 52l7 7 13-13"/>',
  research: '<path d="M14 20h40a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H34l-11 10V50h-9a6 6 0 0 1-6-6V26a6 6 0 0 1 6-6z"/><path d="M44 56v6a6 6 0 0 0 6 6h12l10 9v-9h3a6 6 0 0 0 6-6V44a6 6 0 0 0-6-6h-6" /><path d="M22 31h26M22 40h14"/>',
  'live-call': '<circle cx="26" cy="52" r="11"/><circle cx="70" cy="52" r="11"/><path d="M10 82c2-9 8-13 16-13s14 4 16 13M54 82c2-9 8-13 16-13s14 4 16 13"/><path d="M38 28a14 14 0 0 1 20 0M32 20a24 24 0 0 1 32 0"/>',
  pages: '<rect x="12" y="16" width="72" height="62" rx="8"/><path d="M12 30h72"/><circle cx="22" cy="23" r="1.6" fill="currentColor"/><circle cx="29" cy="23" r="1.6" fill="currentColor"/><path d="M48 40v8M48 48H27v8M48 48h21v8M48 48v8"/><rect x="21" y="56" width="12" height="12" rx="3"/><rect x="42" y="56" width="12" height="12" rx="3"/><rect x="63" y="56" width="12" height="12" rx="3"/>',
  bagel: '<rect x="20" y="22" width="38" height="54" rx="7" transform="rotate(-12 39 49)"/><rect x="38" y="18" width="38" height="54" rx="7" transform="rotate(9 57 45)" fill="currentColor" fill-opacity=".14"/><path d="M30 84h34m-8-6l8 6-8 6"/>',
  events: '<rect x="14" y="14" width="26" height="26" rx="5"/><rect x="22" y="22" width="10" height="10" rx="2" fill="currentColor"/><rect x="56" y="14" width="26" height="26" rx="5"/><rect x="64" y="22" width="10" height="10" rx="2" fill="currentColor"/><rect x="14" y="56" width="26" height="26" rx="5"/><rect x="22" y="64" width="10" height="10" rx="2" fill="currentColor"/><path d="M56 58h8v8h-8zM72 58h10M56 74h12M74 72v10M62 82h6"/>',
};

const pad = (n) => String(n).padStart(2, '0');
const mod = (a, b) => ((a % b) + b) % b;
const wrap180 = (d) => mod(d + 180, 360) - 180;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// A decorative code, not a real one (same idea as on /events/).
function qrSvg() {
  const n = 21;
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const finder = (x, y) => {
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      const dx = x - ox, dy = y - oy;
      if (dx >= 0 && dx < 7 && dy >= 0 && dy < 7) {
        const edge = dx === 0 || dx === 6 || dy === 0 || dy === 6;
        const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        return edge || core ? 1 : 0;
      }
      if (dx >= -1 && dx <= 7 && dy >= -1 && dy <= 7) return 0;
    }
    return null;
  };
  let cells = '';
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const f = finder(x, y);
    if (f === null ? rnd() > 0.5 : f === 1) cells += `<rect x="${x}" y="${y}" width="1.03" height="1.03"/>`;
  }
  return `<svg viewBox="0 0 ${n} ${n}" fill="#091540" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
}

export function mountUseCases(section) {
  const mount = section.querySelector('[data-uc-mount]');
  if (!mount) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cases = data.cases;
  const learnName = Object.fromEntries(data.learns.map((l) => [l.id, l.name]));
  const n = cases.length;
  const step = 360 / n;

  mount.innerHTML = `
    <div class="uc-stage" data-uc-stage tabindex="0" role="group" aria-roledescription="carousel" aria-label="Use cases. Drag the ring, or use the left and right arrow keys.">
      <div class="uc-ring-pos"><ol class="uc-ring" data-uc-ring>${cases.map((c, i) => `
        <li class="uc-card" data-i="${i}" data-tone="${TONES[i % TONES.length]}" style="--i:${i}" aria-roledescription="slide" aria-label="${i + 1} of ${n}: ${esc(c.name)}">
          <div class="uc-face">
            <span class="uc-num">${pad(i + 1)}</span>
            <svg class="uc-icon" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[c.id] || ''}</svg>
            <p class="uc-card-tag">${esc(c.tag)}</p>
            <h3 class="uc-card-name">${esc(c.name)}</h3>
          </div>
        </li>`).join('')}
      </ol></div>
      <p class="uc-hint" data-uc-hint aria-hidden="true"><span>←</span> Drag to spin <span>→</span></p>
    </div>
    <div class="uc-bar">
      <button class="uc-arrow" type="button" data-uc-prev aria-label="Previous use case"><span aria-hidden="true">←</span></button>
      <div class="uc-dots" role="group" aria-label="Choose a use case" data-uc-dots></div>
      <button class="uc-arrow" type="button" data-uc-next aria-label="Next use case"><span aria-hidden="true">→</span></button>
      <button class="uc-pause" type="button" data-uc-pause aria-pressed="false">Pause</button>
    </div>
    <div class="uc-panel" data-uc-panel aria-live="off">
      <div class="uc-main" data-uc-main></div>
      <div class="uc-notes" data-uc-notes></div>
      <div class="uc-stall" data-uc-stall hidden>
        <div class="uc-sign" aria-hidden="true"><div class="uc-qr">${qrSvg()}</div><p>Scan to explore</p><small>Illustrative code</small></div>
        <div class="uc-phone"><span class="uc-island" aria-hidden="true"></span><div class="uc-screen"><iframe class="uc-slice" data-uc-slice data-src="${EVENTS_SLICE}" title="Example experience scrolling on a visitor's phone" tabindex="-1" aria-hidden="true"></iframe></div></div>
        <p class="uc-stall-note">Illustrative example</p>
      </div>
    </div>`;

  const stage = mount.querySelector('[data-uc-stage]');
  const ring = mount.querySelector('[data-uc-ring]');
  const cards = [...ring.children];
  const hint = mount.querySelector('[data-uc-hint]');
  const dotsBox = mount.querySelector('[data-uc-dots]');
  const pauseBtn = mount.querySelector('[data-uc-pause]');
  const panel = mount.querySelector('[data-uc-panel]');
  const main = mount.querySelector('[data-uc-main]');
  const notes = mount.querySelector('[data-uc-notes]');
  const stall = mount.querySelector('[data-uc-stall]');
  const slice = mount.querySelector('[data-uc-slice]');

  const dots = cases.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uc-dot';
    b.setAttribute('aria-label', `Show ${c.name}`);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { userTookOver(); goTo(i); });
    dotsBox.append(b);
    return b;
  });

  /* ---------- geometry: one pixel of drag turns the ring so the card under the finger keeps pace ---------- */
  const proxy = document.createElement('div');
  let degPerPx = 0.17;
  let stepPx = step / degPerPx;
  let heldX = 0;
  let active = -1;

  function measure() {
    const before = gsap.getProperty(proxy, 'x') * degPerPx;
    const radius = cards[0].offsetWidth * 1.2;
    degPerPx = (180 / Math.PI / radius) * 1.15;
    stepPx = step / degPerPx;
    gsap.set(proxy, { x: before / degPerPx });
    drag?.update();
  }

  function render() {
    const rot = gsap.getProperty(proxy, 'x') * degPerPx;
    gsap.set(ring, { rotationY: rot });
    cards.forEach((el, i) => {
      const f = Math.cos((wrap180(i * step + rot) * Math.PI) / 180);
      const o = Math.min(1, Math.max(0, (f + 0.35) / 1.35));
      el.style.opacity = (0.18 + 0.82 * o ** 1.5).toFixed(3);
      el.style.pointerEvents = f > 0.2 ? 'auto' : 'none';
    });
    const idx = mod(Math.round(-rot / step), n);
    if (idx !== active) setActive(idx);
  }

  function goTo(idx) {
    const cur = Math.round(-(gsap.getProperty(proxy, 'x') * degPerPx) / step);
    const delta = mod(idx - mod(cur, n) + n / 2, n) - n / 2;
    const targetX = (-(cur + delta) * step) / degPerPx;
    gsap.killTweensOf(proxy);
    gsap.to(proxy, {
      x: targetX,
      duration: reduced.matches ? 0.01 : 0.95,
      ease: 'power3.inOut',
      onUpdate: () => { render(); },
      onComplete: () => { drag?.update(); },
    });
  }
  const next = (d) => goTo(mod(active + d, n));

  /* ---------- the panel under the ring ---------- */
  const demoFor = (c) => {
    const d = DEMOS[c.id] || c.examples?.[0];
    if (!d) return null;
    return { label: d.label, href: d.href, internal: Boolean(d.internal) };
  };
  let sliceStarted = false;

  function paintPanel(c, i) {
    const demo = demoFor(c);
    main.innerHTML = `
      <p class="uc-kicker"><span>${pad(i + 1)}</span> ${esc(c.tag)}</p>
      <h3 class="uc-title">${esc(c.name)}</h3>
      <p class="uc-line">${esc(c.line)}</p>
      <ul class="uc-chips" aria-label="What you learn">${c.learns.map((id) => `<li>${esc(learnName[id] || id)}</li>`).join('')}</ul>
      ${demo ? `<a class="uc-demo" href="${esc(demo.href)}"${demo.internal ? '' : ' target="_blank" rel="noopener"'}>${esc(demo.label)}<span aria-hidden="true">${demo.internal ? '→' : '↗'}</span></a>` : ''}`;
    const isEvents = c.id === 'events';
    stall.hidden = !isEvents;
    notes.hidden = isEvents;
    notes.innerHTML = isEvents ? '' : `
      <div><h4>A visitor</h4><p>${esc(c.buyer)}</p></div>
      <div><h4>You learn</h4><p>${esc(c.learn)}</p></div>`;
    if (isEvents && !sliceStarted) {
      sliceStarted = true;
      slice.addEventListener('load', syncSlice, { once: true });
      slice.src = slice.dataset.src;
    }
    syncSlice();
  }

  function setActive(idx) {
    const first = active === -1;
    active = idx;
    dots.forEach((d, j) => { d.setAttribute('aria-pressed', String(j === idx)); });
    paintPanel(cases[idx], idx);
    if (!first && !reduced.matches) gsap.fromTo(panel.children, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', stagger: 0.04, overwrite: true, clearProps: 'transform,opacity' });
    arm();
  }

  /* ---------- the phone on the Events card: the slice scrolls itself, down and back up ---------- */
  let sliceRaf = 0;
  function syncSlice() {
    cancelAnimationFrame(sliceRaf);
    if (!sliceStarted || stall.hidden || !inView || document.hidden) return;
    let win, doc;
    try { win = slice.contentWindow; doc = win.document; } catch { return; }
    if (!doc || doc.readyState === 'loading' || !doc.documentElement) return;
    const max = () => Math.max(0, doc.documentElement.scrollHeight - win.innerHeight);
    if (reduced.matches) { win.scrollTo(0, max() * 0.3); return; }
    const DOWN = 24000, HOLD = 1500, UP = 1400, REST = 900, TOTAL = DOWN + HOLD + UP + REST;
    const t0 = performance.now() - ((win.scrollY / (max() || 1)) * DOWN);
    const tick = (now) => {
      const t = (now - t0) % TOTAL;
      let p = 0;
      if (t < DOWN) p = t / DOWN;
      else if (t < DOWN + HOLD) p = 1;
      else if (t < DOWN + HOLD + UP) { const u = (t - DOWN - HOLD) / UP; p = 1 - (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2); }
      win.scrollTo(0, max() * p);
      sliceRaf = requestAnimationFrame(tick);
    };
    sliceRaf = requestAnimationFrame(tick);
  }

  /* ---------- gentle autoplay until the visitor takes over; always pausable ---------- */
  let inView = false, hovering = false, focused = false, paused = false, tookOver = false;
  let timer = null;
  const running = () => !reduced.matches && inView && !hovering && !focused && !paused && !tookOver && !document.hidden;
  function syncPauseBtn() {
    const stopped = paused || tookOver || reduced.matches;
    pauseBtn.textContent = stopped ? 'Play' : 'Pause';
    pauseBtn.setAttribute('aria-pressed', String(stopped));
    panel.setAttribute('aria-live', stopped ? 'polite' : 'off');
    pauseBtn.hidden = reduced.matches;
  }
  function arm() {
    timer?.kill();
    timer = null;
    syncPauseBtn();
    if (running()) timer = gsap.delayedCall(AUTO_MS / 1000, () => next(1));
  }
  function userTookOver() {
    if (!tookOver) { tookOver = true; hint.classList.add('is-gone'); }
    arm();
  }
  pauseBtn.addEventListener('click', () => {
    if (paused || tookOver) { paused = false; tookOver = false; } else paused = true;
    arm();
  });

  /* ---------- input ---------- */
  const drag = Draggable.create(proxy, {
    trigger: stage,
    type: 'x',
    inertia: !reduced.matches,
    dragResistance: 0,
    // A flick carries on (inertia) and settles on a card, at most two cards beyond where the finger let go.
    snap: { x: (v) => Math.round(Math.min(Math.max(v, heldX - 2 * stepPx), heldX + 2 * stepPx) / stepPx) * stepPx },
    onPress() { gsap.killTweensOf(proxy); heldX = this.x; userTookOver(); },
    onDrag() { heldX = this.x; render(); },
    onThrowUpdate: render,
    onClick(e) {
      const card = e.target.closest?.('.uc-card');
      if (card) { userTookOver(); goTo(Number(card.dataset.i)); }
    },
  })[0];

  mount.querySelector('[data-uc-prev]').addEventListener('click', () => { userTookOver(); next(-1); });
  mount.querySelector('[data-uc-next]').addEventListener('click', () => { userTookOver(); next(1); });
  stage.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft') next(-1);
    else if (k === 'ArrowRight') next(1);
    else if (k === 'Home') goTo(0);
    else if (k === 'End') goTo(n - 1);
    else return;
    e.preventDefault();
    userTookOver();
  });
  stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovering = true; arm(); } });
  stage.addEventListener('pointerleave', () => { hovering = false; arm(); });
  stage.addEventListener('focusin', () => { focused = true; arm(); });
  stage.addEventListener('focusout', () => { focused = false; arm(); });
  document.addEventListener('visibilitychange', () => { arm(); syncSlice(); });
  reduced.addEventListener?.('change', () => { arm(); syncSlice(); });

  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    arm();
    syncSlice();
  }, { threshold: 0.25 }).observe(stage);

  let resizeFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { measure(); render(); });
  }).observe(stage);

  measure();
  render();
  section.classList.add('is-ready');
}
