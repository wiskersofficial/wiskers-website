// Use-case carousel: seven tiles on a 3D ring. On wide screens each tile is a landscape card (title and what it
// does on one side, a phone or a browser window playing the real wisker on the other, like the Meet Bagel slide in
// the deck); on narrow screens the picture fills a portrait tile. Drag or flick the ring (GSAP Draggable, snapping to
// a tile). Click a side tile to bring it round; click the front tile to open the wisker and play it.
import gsap from 'gsap';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';
import { CASES } from './cases.js';

gsap.registerPlugin(Draggable, InertiaPlugin);

const MEDIA = '/use-case-wiskers';
const RING_K = 1.16; // ring radius in tile widths (CSS uses the same number)
const AUTO_MS = 6500;

const pad = (n) => String(n).padStart(2, '0');
const mod = (a, b) => ((a % b) + b) % b;
const wrap180 = (d) => mod(d + 180, 360) - 180;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// A decorative code, not a real one (same idea as on /events/). Shown on the Events tile.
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
  const n = CASES.length;
  const step = 360 / n;

  mount.innerHTML = `
    <div class="uc-stage" data-uc-stage tabindex="0" role="group" aria-roledescription="carousel" aria-label="Use cases. Drag the ring, or use the left and right arrow keys. Press Enter to open the one in front.">
      <div class="uc-ring-pos"><ol class="uc-ring" data-uc-ring>${CASES.map((c, i) => `
        <li class="uc-card" data-i="${i}" data-tone="${c.tone}" style="--i:${i}" aria-roledescription="slide" aria-label="${i + 1} of ${n}: ${esc(c.title)}">
          <div class="uc-face">
            <div class="uc-text">
              <p class="uc-eyebrow"><span class="uc-num">${pad(i + 1)}</span>${esc(c.eyebrow)}</p>
              <h3 class="uc-card-name">${esc(c.title)}</h3>
              <p class="uc-card-desc">${esc(c.desc)}</p>
              <span class="uc-play" aria-hidden="true"><i></i>Play it</span>
            </div>
            <div class="uc-device is-${c.device}">
              ${c.device === 'desktop'
                ? '<div class="uc-chrome" aria-hidden="true"><i></i><i></i><i></i></div>'
                : '<span class="uc-island" aria-hidden="true"></span>'}
              <div class="uc-screen">
                <img class="uc-poster" src="${MEDIA}/${c.id}.webp" width="${c.device === 'desktop' ? 800 : 390}" height="${c.device === 'desktop' ? 500 : 844}" alt="The ${esc(c.title)} wisker, on a ${c.device === 'desktop' ? 'computer' : 'phone'}" decoding="async" draggable="false">
                <video class="uc-clip" data-src="${MEDIA}/${c.id}.mp4" muted loop playsinline preload="none" disablepictureinpicture aria-hidden="true" tabindex="-1"></video>
              </div>
              ${c.id === 'events' ? `<div class="uc-sign" aria-hidden="true"><div class="uc-qr">${qrSvg()}</div><b>Scan to explore</b><small>Illustrative code</small></div>` : ''}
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
    <p class="uc-sr" data-uc-live aria-live="off"></p>`;

  const stage = mount.querySelector('[data-uc-stage]');
  const ring = mount.querySelector('[data-uc-ring]');
  const cards = [...ring.children];
  const clips = cards.map((el) => el.querySelector('video'));
  const hint = mount.querySelector('[data-uc-hint]');
  const dotsBox = mount.querySelector('[data-uc-dots]');
  const pauseBtn = mount.querySelector('[data-uc-pause]');
  const live = mount.querySelector('[data-uc-live]');

  clips.forEach((v) => v.addEventListener('playing', () => v.classList.add('is-playing')));

  const dots = CASES.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uc-dot';
    b.setAttribute('aria-label', `Show ${c.title}`);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { userTookOver(); goTo(i); });
    dotsBox.append(b);
    return b;
  });

  const open = (c) => window.open(c.href, '_blank', 'noopener');

  /* ---------- geometry: one pixel of drag turns the ring so the tile under the finger keeps pace ---------- */
  const proxy = document.createElement('div');
  let degPerPx = 0.1;
  let stepPx = step / degPerPx;
  let heldX = 0;
  let active = -1;

  function measure() {
    const before = gsap.getProperty(proxy, 'x') * degPerPx;
    const radius = cards[0].offsetWidth * RING_K;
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
      el.style.opacity = (0.2 + 0.8 * o ** 1.5).toFixed(3);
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

  function setActive(idx) {
    active = idx;
    dots.forEach((d, j) => { d.setAttribute('aria-pressed', String(j === idx)); });
    cards.forEach((el, j) => { el.classList.toggle('is-front', j === idx); });
    live.textContent = `${idx + 1} of ${n}: ${CASES[idx].title}. ${CASES[idx].desc}`;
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
    live.setAttribute('aria-live', stopped ? 'polite' : 'off');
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
      if (i === active) open(CASES[i]); else goTo(i);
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
    else if (k === 'Enter' || k === ' ') open(CASES[active]);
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
