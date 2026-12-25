// Slide 3: the lesson tool's own parts replay one sample session, and the trainer's view fills in beside it.
// Everything is driven by one clock, so the finished state (print, reduced motion) is simply its end.
// data-at="s": on from s. data-span="a,b": on between them. data-open="a,b": a section opens, then closes (no b: stays open).
// data-read="a,b,n": words arrive across that span, stopping after n of them (default: all).
const END = 18.9, HOLD = 7, SESSION = 250;
// What the replay bar says, and where the pointer goes (null: away in their own AI, so no pointer).
const STEPS = [
  [.2, 'Opened Simple interest', '.sec:nth-child(1) .shd'],
  [3.5, 'Read it in full', '.sec:nth-child(1) .shd'],
  [4.1, 'Opened Interest on interest', '.sec:nth-child(2) .shd'],
  [6.1, 'Skimmed it', '.sec:nth-child(2) .shd'],
  [6.4, 'Opened How often it is added', '.sec:nth-child(3) .shd'],
  [9.1, 'Took it to their own AI', '.ctx b'],
  [10.4, 'Locked until the chat comes back', null],
  [13.9, 'Brought the chat back', null],
  [15, 'Opened the final question', '.check-h'],
  [15.8, 'Said they were sure', '#t-sure'],
  [16.6, 'Answered £120. Wrong', '#t-a'],
];

export function mountLesson(slide) {
  const root = slide.querySelector('[data-lesson]'), again = slide.querySelector('.lesson-replay');
  const pick = (name, fn) => [...root.querySelectorAll(`[data-${name}]`)].map(el => fn(el, el.dataset[name].split(',').map(Number)));
  const marks = pick('at', (el, [at]) => ({el, on: t => t >= at}))
    .concat(pick('span', (el, [a, b]) => ({el, on: t => t >= a && t < b})), pick('open', (el, [a, b = Infinity]) => ({el, on: t => t >= a && t < b})));
  const reads = pick('read', (el, [from, to, max]) => {
    const words = splitWords(el);
    return {from, to, words, max: max ?? words.length};
  });
  const labels = (name, i) => root.querySelector(`[data-${name}="${i + 1}"]`);
  const views = reads.map((_, i) => ({count: labels('count', i), bar: labels('bar', i), frac: labels('frac', i)}));
  const pointer = root.querySelector('.pointer'), cap = root.querySelector('.cap'), scrub = root.querySelector('.scrub'), time = root.querySelector('.time');
  for (const [at] of STEPS) { const u = document.createElement('u'); u.style.left = `${at / END * 100}%`; scrub.append(u); }
  root.querySelectorAll('.sec').forEach(sec => { const slab = document.createElement('span'); slab.className = 'slab'; slab.setAttribute('aria-hidden', 'true'); sec.prepend(slab); });
  drawSlabs(root);
  let active = false, reduced = false, raf = 0, start = 0, step = -1;

  function paint(t) {
    for (const {el, on} of marks) el.classList.toggle('is-on', on(t));
    reads.forEach(({from, to, words, max}, i) => {
      const n = Math.round(max * Math.min(1, Math.max(0, (t - from) / (to - from)))), all = words.length, view = views[i];
      words.forEach((w, k) => w.classList.toggle('is-read', k < n));
      const done = t >= to, skim = done && max < all;
      setText(view.count, n ? `${n}/${all} words${done ? skim ? ' · skimmed' : ' · read' : ''}` : 'unopened');
      setText(view.frac, `${n}/${all}`);
      view.bar.style.setProperty('--w', n / all); view.bar.classList.toggle('is-skim', skim);
    });
    const f = Math.min(1, t / END), at = STEPS.findLastIndex(s => t >= s[0]);
    scrub.style.setProperty('--w', f); setText(time, `${clock(f * SESSION)} / ${clock(SESSION)}`);
    if (at !== step) { step = at; setText(cap, at < 0 ? '' : STEPS[at][1]); }
    pointer.classList.toggle('is-on', at >= 0 && !!STEPS[at][2] && t < END - .6);
    if (at >= 0 && STEPS[at][2]) follow(root.querySelector(STEPS[at][2]));
  }
  // Follows the element while sections open and close around it.
  function follow(el) {
    const a = root.getBoundingClientRect(), r = el.getBoundingClientRect();
    pointer.style.transform = `translate(${Math.round(r.left - a.left + Math.min(r.width * .62, 230))}px, ${Math.round(r.top - a.top + r.height * .55)}px)`;
  }
  function tick(now) {
    let t = (now - start) / 1000;
    if (t > END + HOLD) { start = now; t = 0; }
    paint(t);
    raf = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(raf); raf = 0;
    if (reduced) paint(END);
    else if (active) { start = performance.now(); raf = requestAnimationFrame(tick); }
    again.hidden = reduced;
  }
  paint(0);
  again.addEventListener('click', update);
  return {
    activate(on) { if (on !== active) { active = on; update(); } },
    setReduced(on) { if (on !== reduced) { reduced = on; update(); } },
    finish() { cancelAnimationFrame(raf); raf = 0; paint(END); },
    resume: update,
  };
}
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The w and its blue slab, cut from the logo file the same way the lesson tool does it. */
async function drawSlabs(root) {
  try {
    const file = new DOMParser().parseFromString(await (await fetch('/practice/brand/wk-w.svg')).text(), 'image/svg+xml');
    const w = file.querySelector('symbol path').getAttribute('d');
    const cuts = [...file.querySelectorAll('mask path')].map(p => `<path d="${p.getAttribute('d')}" fill="url(#slab-fade)"/>`).join('');
    root.insertAdjacentHTML('beforeend', `<svg class="slab-defs" width="0" height="0" aria-hidden="true"><defs>
      <linearGradient id="slab-fade" gradientUnits="userSpaceOnUse" x1="179" y1="0" x2="199" y2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>
      <mask id="slab-cut" maskUnits="userSpaceOnUse" x="-100" y="-120" width="4000" height="140"><rect x="-100" y="-120" width="4000" height="140" fill="#fff"/>${cuts}</mask></defs></svg>`);
    for (const slab of root.querySelectorAll('.slab')) slab.innerHTML = `<svg viewBox="15.6 -106.8 2400 108.2" preserveAspectRatio="xMinYMin meet"><g mask="url(#slab-cut)"><path d="${w}"/><path d="M180.6 -50V-47.8Q180.6 -24.4 168.4 -11.5Q156.2 1.4 133.4 1.4V4H186V-50Z"/><rect x="176" y="-108" width="2400" height="112"/></g></svg>`;
  } catch { /* the bars still read without the artwork */ }
}

/** Wrap each word in a span, leaving nested elements (the looked-up term) in place. */
function splitWords(el) {
  const words = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const parts = node.textContent.split(/(\s+)/).filter(Boolean).map(part => {
      if (!part.trim()) return document.createTextNode(part);
      const w = document.createElement('span'); w.className = 'w'; w.textContent = part; words.push(w); return w;
    });
    node.replaceWith(...parts);
  }
  return words;
}

// Slide 8: the class view. Rows are learners, columns are lesson sections.
// . read, s skimmed, x got stuck. Section 5 has five x's: the slide's text says so.
const CLASS = ['....x...', '.s..x.s.', '........', '..s.x...', '....s...', '.s..x...', '......s.', '...sx.s.'];
export function mountClassView(el) {
  const kind = {'.': 'read', s: 'skim', x: 'stuck'};
  el.append(cell('i'), ...[...'12345678'].map(n => cell('small', n)));
  CLASS.forEach((row, r) => el.append(cell('small', `Learner ${r + 1}`), ...[...row].map((c, i) => { const e = cell('i'); e.dataset.kind = kind[c]; e.style.setProperty('--d', r + i); return e; })));
  function cell(tag, text = '') { const e = document.createElement(tag); e.textContent = text; return e; }
}
