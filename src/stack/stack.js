// Adds the choosing and filtering to the How we build and Use cases pages. Both pages work without it.
import { initGlyphWaves } from '../home-v6/glyph-wave.js';

const root = document.querySelector('.v6-home');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const dataEl = document.getElementById('stack-data');
const data = dataEl ? JSON.parse(dataEl.textContent) : { stages: [], cases: [], learns: [] };
const params = new URLSearchParams(location.search);

function setParam(name, value) {
  const url = new URL(location.href);
  if (value) url.searchParams.set(name, value); else url.searchParams.delete(name);
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function chip(label, pressed, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sk-chip';
  b.textContent = label;
  b.setAttribute('aria-pressed', String(pressed));
  b.addEventListener('click', onClick);
  return b;
}

/* ---------- How we build: walk a use case through the five steps ---------- */
const chooser = document.querySelector('[data-sk-chooser]');
if (chooser) {
  const chips = chooser.querySelector('[data-sk-chips]');
  const open = chooser.querySelector('[data-sk-open]');
  const stages = [...document.querySelectorAll('[data-sk-stage]')];
  const buttons = [];

  function select(id) {
    const c = data.cases.find((x) => x.id === id);
    buttons.forEach(({ b, key }) => b.setAttribute('aria-pressed', String(key === (c ? c.id : ''))));
    for (const stage of stages) {
      const line = stage.querySelector('[data-sk-case]');
      const text = c?.path[stage.dataset.skStage];
      line.textContent = text || '';
      line.hidden = !text;
    }
    open.replaceChildren();
    if (c) {
      const a = document.createElement('a');
      a.className = 'v6-text-link';
      a.href = `/use-cases/#${c.id}`;
      a.append(`See “${c.name}” as a use case`);
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      a.append(arrow);
      open.append(a);
    }
    open.hidden = !c;
    setParam('case', c ? c.id : '');
  }

  const initial = data.cases.some((c) => c.id === params.get('case')) ? params.get('case') : '';
  for (const entry of [{ id: '', name: 'Any job' }, ...data.cases]) {
    const b = chip(entry.name, entry.id === initial, () => select(entry.id));
    buttons.push({ b, key: entry.id });
    chips.append(b);
  }
  chooser.hidden = false;
  select(initial);
  if (initial && location.hash === '#pipeline') document.getElementById('pipeline')?.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth' });
}

/* ---------- Use cases: start from what you need to learn ---------- */
const ucChooser = document.querySelector('[data-uc-chooser]');
if (ucChooser) {
  const chips = ucChooser.querySelector('[data-uc-chips]');
  const count = ucChooser.querySelector('[data-uc-count]');
  const cards = [...document.querySelectorAll('[data-uc-case]')];
  const buttons = [];

  function filter(id) {
    let shown = 0;
    for (const card of cards) {
      const match = !id || card.dataset.learns.split(' ').includes(id);
      card.hidden = !match;
      if (match) shown += 1;
    }
    buttons.forEach(({ b, key }) => b.setAttribute('aria-pressed', String(key === id)));
    const name = data.learns.find((l) => l.id === id)?.name.toLowerCase();
    count.textContent = id ? `Showing ${shown} of ${cards.length}, for “${name}”.` : `Showing all ${cards.length}.`;
    setParam('learn', id);
  }

  // A link to one use case (a #hash) always wins over a saved filter, so the card is there to land on.
  const wanted = params.get('learn');
  const initial = !location.hash && data.learns.some((l) => l.id === wanted) ? wanted : '';
  for (const entry of [{ id: '', name: 'Anything' }, ...data.learns]) {
    const b = chip(entry.name, entry.id === initial, () => filter(entry.id));
    buttons.push({ b, key: entry.id });
    chips.append(b);
  }
  ucChooser.hidden = false;
  filter(initial);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

/* ---------- scroll: glyph waves, step lines, progress ---------- */
const glyphs = initGlyphWaves(root);
const targets = [...root.querySelectorAll('[data-glyph-wave]')];
const heroGlyph = root.querySelector('[data-sk-hero-glyph]');
const points = [...root.querySelectorAll('[data-sk-point]')];
const bar = document.querySelector('[data-sk-progress]');
let ticking = false;

function update() {
  ticking = false;
  const vh = window.visualViewport?.height || window.innerHeight;
  const doc = document.documentElement;
  bar?.style.setProperty('--v6-page-progress', clamp(window.scrollY / Math.max(1, doc.scrollHeight - vh)).toFixed(4));
  for (const target of targets) {
    if (target === heroGlyph) continue;
    if (reduced.matches) { glyphs.update(target, 1); continue; }
    const rect = target.getBoundingClientRect();
    const travel = Math.max(1, Math.min(glyphs.getTravelDistance(target, 48), vh * 0.76 - Math.min(rect.height, vh * 0.25)));
    glyphs.update(target, clamp((vh * 0.9 - rect.top) / travel));
  }
  for (const point of points) {
    const target = point.querySelector('[data-glyph-wave]');
    const rect = target.getBoundingClientRect();
    const travel = Math.max(1, Math.min(glyphs.getTravelDistance(target, 48), vh * 0.76));
    const p = reduced.matches ? 1 : clamp((vh * 0.9 - rect.top) / travel);
    point.style.setProperty('--v6-stage-progress-percent', `${(p * 100).toFixed(1)}%`);
  }
}
const schedule = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule, { passive: true });
document.fonts?.ready.then(schedule);
update();

/* the headline's last word turns to italic once, on arrival */
if (heroGlyph) {
  if (reduced.matches) glyphs.update(heroGlyph, 1);
  else {
    const start = performance.now() + 450;
    const run = (now) => {
      const p = clamp((now - start) / 1900);
      glyphs.update(heroGlyph, p);
      if (p < 1) requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  }
}
