// Slide 3: a sample lesson plays by itself while the record beside it fills in.
// Everything is driven by one clock, so the finished state (print, reduced motion) is simply its end.
// data-at="s": switch on at s seconds. data-read="from,to": words light up across that span.
const END = 10.5, HOLD = 6;

export function mountLesson(slide) {
  const root = slide.querySelector('[data-lesson]'), again = slide.querySelector('.lesson-replay');
  const marks = [...root.querySelectorAll('[data-at]')].map(el => ({el, at: Number(el.dataset.at)}));
  const reads = [...root.querySelectorAll('[data-read]')].map(el => {
    const [from, to] = el.dataset.read.split(',').map(Number);
    return {from, to, words: splitWords(el)};
  });
  let active = false, reduced = false, raf = 0, start = 0;

  function paint(t) {
    for (const {el, at} of marks) el.classList.toggle('is-on', t >= at);
    for (const {from, to, words} of reads) {
      const n = Math.round(words.length * Math.min(1, Math.max(0, (t - from) / (to - from))));
      words.forEach((w, i) => w.classList.toggle('is-read', i < n));
    }
  }
  function tick(now) {
    const t = (now - start) / 1000;
    if (t > END + HOLD) start = now;
    paint(t > END + HOLD ? 0 : t);
    raf = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(raf); raf = 0;
    if (reduced) paint(END);
    else if (active) { start = performance.now(); raf = requestAnimationFrame(tick); }
    again.hidden = reduced;
  }
  again.addEventListener('click', update);
  return {
    activate(on) { if (on !== active) { active = on; update(); } },
    setReduced(on) { if (on !== reduced) { reduced = on; update(); } },
    finish() { cancelAnimationFrame(raf); raf = 0; paint(END); },
    resume: update,
  };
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

// Slide 6: the class view. Rows are learners, columns are lesson sections.
// . read, s skimmed, x got stuck. Section 5 has five x's: the slide's text says so.
const CLASS = ['....x...', '.s..x.s.', '........', '..s.x...', '....s...', '.s..x...', '......s.', '...sx.s.'];
export function mountClassView(el) {
  const kind = {'.': 'read', s: 'skim', x: 'stuck'};
  el.append(cell('i'), ...[...'12345678'].map(n => cell('small', n)));
  CLASS.forEach((row, r) => el.append(cell('small', `Learner ${r + 1}`), ...[...row].map((c, i) => { const e = cell('i'); e.dataset.kind = kind[c]; e.style.setProperty('--d', r + i); return e; })));
  function cell(tag, text = '') { const e = document.createElement(tag); e.textContent = text; return e; }
}
