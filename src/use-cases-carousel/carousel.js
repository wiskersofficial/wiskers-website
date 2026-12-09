// Use-case carousel: seven tiles on a 3D ring, each one the real wisker (a poster that plays a short clip of it).
// Drag or flick the ring (GSAP Draggable with inertia, snapping to a tile). Click a side tile to bring it round;
// click the front tile to open the wisker and play it. The use cases come from the same data as /use-cases/.
import gsap from 'gsap';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';
import data from '../stack/stack-data.json';

gsap.registerPlugin(Draggable, InertiaPlugin);

const MEDIA = '/use-case-wiskers';
// Where each tile and its panel button go. Anything not listed uses its first example in stack-data.json.
const DEMOS = {
  // Dogfood 1 (Square Lead Vibe), our own "find your lead moment" game, stands in until there is a call-specific demo.
  'live-call': { label: 'Try the lead-moment game', href: '/leadgen/#v6-examples' },
  // The tile plays the slice (a different one from Stories, swiped); the panel button explains how stalls work.
  events: { label: 'See how stalls work', href: '/events/', internal: true, play: '/bagel/MSW26NO05002/index.html' },
};
const TONES = ['coral', 'blue', 'green', 'paper', 'coral', 'blue', 'green'];
const AUTO_MS = 6500;

const pad = (n) => String(n).padStart(2, '0');
const mod = (a, b) => ((a % b) + b) % b;
const wrap180 = (d) => mod(d + 180, 360) - 180;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function mountUseCases(section) {
  const mount = section.querySelector('[data-uc-mount]');
  if (!mount) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cases = data.cases;
  const learnName = Object.fromEntries(data.learns.map((l) => [l.id, l.name]));
  const n = cases.length;
  const step = 360 / n;

  const demoFor = (c) => {
    const d = DEMOS[c.id] || c.examples?.[0];
    return d ? { label: d.label, href: d.href, internal: Boolean(d.internal), play: d.play || d.href } : null;
  };

  mount.innerHTML = `
    <div class="uc-stage" data-uc-stage tabindex="0" role="group" aria-roledescription="carousel" aria-label="Use cases. Drag the ring, or use the left and right arrow keys. Press Enter to open the one in front.">
      <div class="uc-ring-pos"><ol class="uc-ring" data-uc-ring>${cases.map((c, i) => `
        <li class="uc-card" data-i="${i}" data-tone="${TONES[i % TONES.length]}" style="--i:${i}" aria-roledescription="slide" aria-label="${i + 1} of ${n}: ${esc(c.name)}">
          <div class="uc-face">
            <img class="uc-poster" src="${MEDIA}/${c.id}.webp" width="390" height="586" alt="The ${esc(c.name)} wisker, on a phone" decoding="async" draggable="false">
            <video class="uc-clip" data-src="${MEDIA}/${c.id}.mp4" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true" tabindex="-1"></video>
            <span class="uc-shade" aria-hidden="true"></span>
            <span class="uc-num">${pad(i + 1)}</span>
            <span class="uc-play" aria-hidden="true"><i></i>Play</span>
            <div class="uc-card-text">
              <p class="uc-card-tag">${esc(c.tag)}</p>
              <h3 class="uc-card-name">${esc(c.name)}</h3>
            </div>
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
    </div>`;

  const stage = mount.querySelector('[data-uc-stage]');
  const ring = mount.querySelector('[data-uc-ring]');
  const cards = [...ring.children];
  const clips = cards.map((el) => el.querySelector('video'));
  const hint = mount.querySelector('[data-uc-hint]');
  const dotsBox = mount.querySelector('[data-uc-dots]');
  const pauseBtn = mount.querySelector('[data-uc-pause]');
  const panel = mount.querySelector('[data-uc-panel]');
  const main = mount.querySelector('[data-uc-main]');
  const notes = mount.querySelector('[data-uc-notes]');

  clips.forEach((v) => v.addEventListener('playing', () => v.classList.add('is-playing')));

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

  /* ---------- opening a wisker ---------- */
  function open(c) {
    const demo = demoFor(c);
    if (demo) window.open(demo.play, '_blank', 'noopener');
  }

  /* ---------- geometry: one pixel of drag turns the ring so the tile under the finger keeps pace ---------- */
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

  /* ---------- the clips: load once the ring is near, play the front tile and its neighbours ---------- */
  function syncClips() {
    clips.forEach((v, i) => {
      if (reduced.matches || !inView || document.hidden) { v.pause(); return; }
      if (!v.getAttribute('src')) v.src = v.dataset.src;
      const gap = Math.abs(wrap180((i - active) * step));
      if (gap < step * 1.1) v.play().catch(() => {});
      else v.pause();
    });
  }

  /* ---------- the panel under the ring ---------- */
  function paintPanel(c, i) {
    const demo = demoFor(c);
    main.innerHTML = `
      <p class="uc-kicker"><span>${pad(i + 1)}</span> ${esc(c.tag)}</p>
      <h3 class="uc-title">${esc(c.name)}</h3>
      <p class="uc-line">${esc(c.line)}</p>
      <ul class="uc-chips" aria-label="What you learn">${c.learns.map((id) => `<li>${esc(learnName[id] || id)}</li>`).join('')}</ul>
      ${demo ? `<a class="uc-demo" href="${esc(demo.href)}"${demo.internal ? '' : ' target="_blank" rel="noopener"'}>${esc(demo.label)}<span aria-hidden="true">${demo.internal ? '→' : '↗'}</span></a>` : ''}`;
    notes.innerHTML = `
      <div><h4>A visitor</h4><p>${esc(c.buyer)}</p></div>
      <div><h4>You learn</h4><p>${esc(c.learn)}</p></div>`;
  }

  function setActive(idx) {
    const first = active === -1;
    active = idx;
    dots.forEach((d, j) => { d.setAttribute('aria-pressed', String(j === idx)); });
    cards.forEach((el, j) => { el.classList.toggle('is-front', j === idx); });
    paintPanel(cases[idx], idx);
    if (!first && !reduced.matches) gsap.fromTo(panel.children, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', stagger: 0.04, overwrite: true, clearProps: 'transform,opacity' });
    syncClips();
    arm();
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
    // A flick carries on (inertia) and settles on a tile, at most two tiles beyond where the finger let go.
    snap: { x: (v) => Math.round(Math.min(Math.max(v, heldX - 2 * stepPx), heldX + 2 * stepPx) / stepPx) * stepPx },
    onPress() { gsap.killTweensOf(proxy); heldX = this.x; userTookOver(); },
    onDrag() { heldX = this.x; render(); },
    onThrowUpdate: render,
    onClick(e) {
      const card = e.target.closest?.('.uc-card');
      if (!card) return;
      userTookOver();
      const i = Number(card.dataset.i);
      if (i === active) open(cases[i]); else goTo(i);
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
    else if (k === 'Enter' || k === ' ') open(cases[active]);
    else return;
    e.preventDefault();
    userTookOver();
  });
  stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovering = true; arm(); } });
  stage.addEventListener('pointerleave', () => { hovering = false; arm(); });
  stage.addEventListener('focusin', () => { focused = true; arm(); });
  stage.addEventListener('focusout', () => { focused = false; arm(); });
  document.addEventListener('visibilitychange', () => { arm(); syncClips(); });
  reduced.addEventListener?.('change', () => { arm(); syncClips(); });

  new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting);
    arm();
    syncClips();
  }, { threshold: 0.2 }).observe(stage);

  let resizeFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { measure(); render(); });
  }).observe(stage);

  measure();
  render();
  section.classList.add('is-ready');
}
