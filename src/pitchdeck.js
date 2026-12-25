import {mountDeckWaveGrid} from './deck-wave-grid.js';
import {mountLesson, mountClassView} from './pitchdeck-lesson.js';
import {mountGlassTiles} from './pitchdeck-glass.js';
import {initGlyphWaves} from './home-v6/glyph-wave.js';
import {initHoverWarp} from './home-v6/hover-warp.js';
import './home-v6/glyph-wave.css';
import './home-v6/hover-warp.css';

// Deck shell: active slide, keyboard navigation, motion toggle, print stills,
// and one scroll loop that drives every scroll-tracked effect.
document.documentElement.classList.add('js');
const slides = [...document.querySelectorAll('.slide')], links = [...document.querySelectorAll('.deck-nav a')];
const counter = document.getElementById('current-slide'), progressBar = document.getElementById('progress-bar');
const motion = document.querySelector('.deck-motion'), brand = document.querySelector('.deck-brand img');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const LIGHT = new Set(['paper', 'mist', 'sage', 'blush']);
const clamp = v => Math.min(1, Math.max(0, v));
let paused = reduce.matches, active = null, printing = false;
const still = () => paused || reduce.matches || printing;

const wave = mountDeckWaveGrid(document.querySelector('.wave-stage'), {every: 5200});
const lessonSlide = document.getElementById('slide-3'), lesson = mountLesson(lessonSlide);
mountClassView(document.querySelector('[data-class-grid]'));
const glyphs = initGlyphWaves(document);
const glass = mountGlassTiles(slides);

let warpFrame = 0;
const warp = initHoverWarp(document, () => { if (!warpFrame) warpFrame = requestAnimationFrame(tickWarp); });
function tickWarp(now) { warpFrame = 0; if (warp.update(now)) warpFrame = requestAnimationFrame(tickWarp); }
addEventListener('resize', () => warp.measure(), {passive: true});
document.fonts?.ready.then(() => warp.measure());

// Blocks that animate as one piece. Each gets its own --p, so it plays when it is on screen itself.
const BLOCKS = '.trend, .raised ul, .whole, .targets, .now-stats, .class-grid, .split';

// What each slide animates, collected once.
const scenes = slides.map(slide => ({
  slide,
  blocks: [...slide.querySelectorAll(BLOCKS)],
  glyphs: [...slide.querySelectorAll('.glyph-wave')],
  counts: [...slide.querySelectorAll('[data-count-to]')].map(el => ({el, to: Number(el.dataset.countTo), prefix: el.dataset.prefix || '', suffix: el.dataset.suffix || ''})),
}));
for (const {counts} of scenes) for (const c of counts) { c.el.style.display = 'inline-block'; c.el.style.minWidth = `${c.el.offsetWidth}px`; }
document.fonts?.ready.then(() => { for (const {counts} of scenes) for (const c of counts) { c.el.style.minWidth = ''; c.el.style.minWidth = `${c.el.offsetWidth}px`; } });

const fmt = n => n >= 1000 ? n.toLocaleString('en-GB') : String(n);
let introTime = null;

/**
 * Scroll progress for one element, from where its own middle is on the screen: it starts once the
 * element is well in view and ends just before it settles, so the change happens around mid-screen.
 * `left` is how much page is still to scroll, in screens.
 */
const SPAN = .38;
function progress(el, slideRect, left) {
  const r = el.getBoundingClientRect(), vh = innerHeight, mid = (r.top + r.height / 2) / vh;
  // A slide that fits the screen stops with its top at 0, so everything on it must finish by then.
  const rest = slideRect.height <= vh * 1.05 ? mid - slideRect.top / vh + .04 : .42;
  const end = Math.max(.3, rest, mid - left + .03);
  const start = Math.min(end + SPAN, Math.max(.98, end + .1));
  return clamp((start - mid) / (start - end));
}

/** Every progress value a scene needs. Reads only, so painting never forces a second layout. */
function measure({slide, blocks, glyphs: targets, counts}, left) {
  const r = slide.getBoundingClientRect(), of = el => progress(el, r, left);
  return {
    p: clamp((.5 - r.top / innerHeight) / .46),
    visible: r.top < innerHeight * .8 && r.bottom > 0,
    blocks: blocks.map(of), glyphs: targets.map(of), counts: counts.map(c => of(c.el)),
  };
}

/** Paints a scene from measured values, or all at one value when `m` is a number. */
function paintScene({slide, blocks, glyphs: targets, counts}, m) {
  const at = (key, i) => typeof m === 'number' ? m : m[key][i];
  slide.style.setProperty('--p', (typeof m === 'number' ? m : m.p).toFixed(4));
  blocks.forEach((b, i) => b.style.setProperty('--p', at('blocks', i).toFixed(4)));
  targets.forEach((t, i) => glyphs.update(t, at('glyphs', i)));
  counts.forEach((c, i) => {
    const v = Math.round(c.to * (1 - Math.pow(1 - at('counts', i), 2)));
    c.el.textContent = `${c.prefix}${fmt(v)}${c.suffix}`;
  });
}

function frame(now = performance.now()) {
  queued = false;
  const range = document.documentElement.scrollHeight - innerHeight;
  progressBar.style.width = `${range > 0 ? Math.min(100, scrollY / range * 100) : 0}%`;
  const left = Math.max(0, range - scrollY) / innerHeight;
  const measured = scenes.map(scene => measure(scene, left));
  scenes.forEach((scene, i) => {
    const m = measured[i];
    // Also marks arrival here, so the deck never depends on observer callbacks alone.
    if (m.visible) scene.slide.classList.add('is-visible');
    if (still()) paintScene(scene, 1);
    else if (scene.slide.id === 'slide-1') {
      // The title slide is already in place on load, so its words morph on a short timer.
      introTime ??= now;
      const p = clamp((now - introTime) / 1700);
      paintScene(scene, p);
      if (p < 1) requestFrame();
    } else paintScene(scene, m);
  });
}
let queued = false, fallback = 0;
// rAF, with a timer fallback for tabs that are not painting yet.
function requestFrame() {
  if (queued) return; queued = true;
  requestAnimationFrame(t => { clearTimeout(fallback); if (queued) frame(t); });
  fallback = setTimeout(() => { if (queued) frame(); }, 150);
}
addEventListener('scroll', requestFrame, {passive: true});
addEventListener('resize', requestFrame, {passive: true});

function setActive(slide) {
  if (active === slide) return;
  active = slide; counter.textContent = slide.dataset.slide;
  // Slides next to the active one fetch their heavy backgrounds (the team photo) ahead of arrival.
  const at = slides.indexOf(slide);
  slides.forEach((s, i) => { if (Math.abs(i - at) <= 1) s.classList.add('is-near'); });
  links.forEach(a => a.hash === `#${slide.id}` ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current'));
  const light = LIGHT.has(slide.dataset.theme);
  document.documentElement.classList.toggle('tone-light', light);
  brand.src = light ? '/pitchdeck-assets/wiskers-v2-wordmark-dark.svg' : '/pitchdeck-assets/wiskers-v2-wordmark-light.svg';
  slide.id === 'slide-1' ? wave.play() : wave.pause();
  if (!printing) glass.focus(slide);
}

// The active slide is whichever one covers the middle of the screen.
function pickActive() {
  const mid = innerHeight / 2;
  const hit = slides.find(s => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
  if (hit) setActive(hit);
  // The lesson starts playing once its slide has all but settled, so nobody misses the first steps.
  const r = lessonSlide.getBoundingClientRect();
  lesson.activate(r.top <= innerHeight * .15 && r.bottom > mid);
}
addEventListener('scroll', () => requestAnimationFrame(pickActive), {passive: true});

const observer = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (isIntersecting) target.classList.add('is-visible');
  }
}, {rootMargin: '0px 0px -20% 0px'});
slides.forEach(s => observer.observe(s));

function updateMotion() {
  document.documentElement.classList.toggle('no-motion', still());
  motion.disabled = reduce.matches; motion.setAttribute('aria-pressed', String(paused));
  motion.textContent = paused ? 'Resume motion' : 'Pause motion';
  wave.setReduced(still()); lesson.setReduced(still()); warp.setPaused(still());
  requestFrame();
}
motion.addEventListener('click', () => { paused = !paused; updateMotion(); });
reduce.addEventListener('change', () => { paused = reduce.matches; updateMotion(); });

addEventListener('keydown', e => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const el = document.activeElement;
  if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(el?.tagName) || el?.classList.contains('wave-stage')) return;
  const dir = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(e.key) ? 1 : ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key) ? -1 : 0;
  if (!dir) return;
  e.preventDefault();
  const i = Math.max(0, Math.min(slides.length - 1, slides.indexOf(active ?? slides[0]) + dir));
  slides[i].scrollIntoView({behavior: still() ? 'auto' : 'smooth'});
});

// Images further down (lazy <img>s and the team photo) stay off the first load.
// They load on approach, or here: for print, and once the page is idle, so printing later has them.
function loadAllImages() {
  slides.forEach(s => s.classList.add('is-near'));
  document.querySelectorAll('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; });
}
addEventListener('load', () => {
  if (navigator.connection?.saveData) return;
  const idle = window.requestIdleCallback || (cb => setTimeout(cb, 1500));
  setTimeout(() => idle(loadAllImages, {timeout: 3000}), 1000);
}, {once: true});

// Print and PDF: every effect in its finished state.
function finishAll() {
  scenes.forEach(s => paintScene(s, 1)); slides.forEach(s => s.classList.add('is-visible'));
  loadAllImages();
}
addEventListener('beforeprint', () => {
  printing = true; finishAll(); glass.release();
  wave.setReduced(true);
  document.querySelector('.wave-print').src = document.querySelector('.wave-grid').toDataURL();
  lesson.finish();
});
addEventListener('afterprint', () => { printing = false; updateMotion(); lesson.resume(); if (active) glass.focus(active); });

// Headless PDF export has no scroll, so show every slide finished straight away.
// Automated checks (webdriver) also freeze effects at their finished state, so layouts are measured as presented.
if (matchMedia('print').matches || navigator.webdriver) { printing = true; finishAll(); }

setActive(slides.find(s => `#${s.id}` === location.hash) || slides[0]);
updateMotion();
pickActive();
frame();

// Deep links (#slide-6): land on the slide even after fonts and images shift the layout.
const linked = slides.find(s => `#${s.id}` === location.hash);
if (linked) {
  history.scrollRestoration = 'manual';
  const align = () => { if (location.hash === `#${linked.id}`) { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, linked.offsetTop); document.documentElement.style.scrollBehavior = ''; } };
  align(); document.fonts?.ready.then(align);
  addEventListener('load', () => { align(); requestFrame(); }, {once: true});
}
