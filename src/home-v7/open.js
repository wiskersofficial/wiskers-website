// Home: "Open one. We'll watch."
// Three real Wiskers experiences open full screen. While one is open the page listens to it (taps, scroll depth, and any choice the
// experience reports with bagel:signal), then shows the read-out a client's team would see. All of it lives in memory in this tab:
// nothing is stored and nothing is sent. The experiences are same-origin, which is what lets the page observe them.

import { adapters, plural } from './open-adapters.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const GENERIC = new Set(['the screen', 'the 3D scene']);

const stage = $('[data-stage]');
if (stage) init();

function init() {
  const frame = $('[data-stage-frame]', stage);
  const nameEl = $('[data-stage-name]', stage);
  const railTime = $('[data-rail-time]', stage);
  const railTaps = $('[data-rail-taps]', stage);
  const saw = $('[data-saw]');
  const sawTitle = $('[data-saw-title]', saw);
  const sawCard = $('[data-saw-card]', saw);
  const sawFrom = $('[data-saw-from]', saw);
  const sawLines = $('[data-saw-lines]', saw);
  const sawTrack = $('[data-saw-track]', saw);
  const sawNext = $('[data-saw-next]', saw);
  const stageSeen = $('[data-stage-seen]', stage);
  const frameWrap = $('[data-stage-frame-wrap]', stage);
  const cards = $$('.open-card');
  const statRows = $$('.saw-stats > div', saw).map((r) => ({ dt: $('dt', r), dd: $('dd', r) }));
  const sawLearnText = $('[data-saw-learn-text]', saw);
  const sawMoveText = $('[data-saw-move-text]', saw);
  const sawOrdText = $('[data-saw-ord-text]', saw);
  const sawViz = $('[data-saw-viz]', saw);
  const sawReplay = $('[data-saw-replay]', saw);
  const talkEcho = $('[data-talk-echo]');
  const talkEchoText = $('[data-talk-echo-text]');
  const talkEchoNext = $('[data-talk-echo-next]');
  const talk = $('[data-talk]');
  const talkOpt = $('[data-talk-opt]');
  const talkWith = $('[data-talk-with]');
  const behind = [$('.hero-pin'), $('#main-content'), $('.site-foot')].filter(Boolean);

  const closeBtn = $('[data-stage-close]', stage);
  const stageNote = $('.stage-note', stage);
  const visits = [];
  let closeTimer = 0;
  let cur = null;
  let timer = 0;
  let lastCard = null;
  let summary = '';

  // ---------- open and close ----------
  // The chip only pulses. What was seen is kept back for the read-out.
  function setSeen(_text, hit = true) {
    stageSeen.classList.remove('is-hit');
    if (hit) { void stageSeen.offsetWidth; stageSeen.classList.add('is-hit'); }
  }

  // The button says what it does: for a live experience it opens the read-out, for a plain view it just goes back.
  function setCloseLabel(passive) {
    const arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = passive ? '←' : '→';
    if (passive) closeBtn.replaceChildren(arrow, ' Back to the read-out');
    else closeBtn.replaceChildren('See what we saw ', arrow);
    stageNote.textContent = passive
      ? 'An invented team, shown so you can see the page. Press Esc or “Back to the read-out” when you are done.'
      : 'Listening here, in this browser only. Nothing is sent. Press Esc or “See what we saw” when you are done.';
  }

  const specOf = (card) => ({ exp: card.dataset.exp, name: card.dataset.name, src: card.dataset.src, shape: card.dataset.shape });

  function open(spec, from, passive = false) {
    if (cur) return;
    clearTimeout(closeTimer);
    const r = (from || lastCard || cards[0]).getBoundingClientRect();
    // The iris opens from the tapped card, kept inside the viewport, and grows just far enough to cover the farthest corner.
    const ox = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth);
    const oy = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight);
    stage.style.setProperty('--ox', `${Math.round(ox)}px`);
    stage.style.setProperty('--oy', `${Math.round(oy)}px`);
    stage.style.setProperty('--rad', `${Math.ceil(Math.hypot(Math.max(ox, innerWidth - ox), Math.max(oy, innerHeight - oy))) + 40}px`);
    stage.dataset.shape = spec.shape;
    stage.dataset.passive = passive ? '1' : '';
    setCloseLabel(passive);
    document.documentElement.classList.add('has-stage');
    // One history entry per open stage, so the browser's Back button closes the stage instead of leaving the page.
    history.pushState({ wkStage: spec.exp }, '');
    nameEl.textContent = `Using ${spec.name}`;
    // What an experience-specific adapter reports goes into the same timeline as the generic taps.
    const api = { now: () => (cur ? now() : 0), emit(kind, label) { if (!cur) return; cur.events.push({ k: kind, t: now(), label }); setSeen(); } };
    cur = { id: spec.exp, name: spec.name, passive, ad: !passive && adapters[spec.exp] ? adapters[spec.exp](api) : null, t0: performance.now(), events: [], labels: new Map(), maxScroll: 0, marks: new Set(), swipes: 0 };
    setSeen('Waiting for your first move', false);
    frameWrap.classList.add('is-loading');
    railTime.textContent = '0 s';
    railTaps.textContent = '0 taps';
    stage.hidden = false;
    stage.classList.remove('is-closing');
    void stage.offsetWidth; // let the closed state paint so the iris has something to open from
    stage.classList.add('is-open');
    document.documentElement.style.overflow = 'hidden';
    behind.forEach((el) => { el.inert = true; });
    // replace, not assign: a frame load would otherwise add a browser-history entry, and Back would step the frame instead of closing the stage
    frame.contentWindow.location.replace(spec.src);
    closeBtn.focus({ preventScroll: true });
    timer = setInterval(tickRail, 250);
  }

  function close() {
    if (!cur) return;
    if (history.state && history.state.wkStage) { history.back(); setTimeout(() => { if (cur) closeNow(); }, 400); } else closeNow();
  }

  function closeNow() {
    if (!cur) return;
    let visit = null;
    if (!cur.passive) {
      try { cur.ad && cur.ad.stop(frame.contentDocument); } catch { /* frame already gone */ }
      visit = finish(cur);
      visits.push(visit);
    }
    cur = null;
    clearInterval(timer);
    stage.classList.add('is-closing');
    stage.classList.remove('is-open');
    const wait = reduce ? 220 : 480;
    closeTimer = setTimeout(() => {
      if (cur) return; // opened again before this finished
      stage.hidden = true;
      stage.classList.remove('is-closing');
      frame.contentWindow.location.replace('about:blank');
      document.documentElement.style.overflow = '';
      behind.forEach((el) => { el.inert = false; });
      document.documentElement.classList.remove('has-stage');
      saw.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      sawCard.setAttribute('tabindex', '-1');
      sawCard.focus({ preventScroll: true });
    }, wait);
    if (visit) render(visit);
  }

  cards.forEach((c) => c.addEventListener('click', () => { lastCard = c; open(specOf(c), c); }));
  closeBtn.addEventListener('click', close);
  addEventListener('popstate', () => {
    if (cur) closeNow();
    else if (history.state && history.state.wkStage) history.replaceState(null, ''); // Forward onto an old entry: nothing to show, so clean it
  });
  // A reload or a Forward onto an old entry must not leave a stage state behind.
  if (history.state && history.state.wkStage) history.replaceState(null, '');
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) close(); });

  // ---------- listening ----------
  const now = () => Math.round(performance.now() - cur.t0);

  function tickRail() {
    if (!cur) return;
    railTime.textContent = `${Math.floor((performance.now() - cur.t0) / 1000)} s`;
  }

  const clean = (s) => (s || '').replace(/[✓✔]/g, '').replace(/\s+/g, ' ').trim().replace(/\s+(open|locked|read)$/i, '');
  const short = (s) => (s.length > 30 ? s.slice(0, 28).trimEnd() + '…' : s);
  function labelOf(t) {
    // The frame has its own Element class, so instanceof would always be false here; check the node type instead.
    if (!t || t.nodeType !== 1) return 'the screen';
    if (t.closest('canvas')) return 'the 3D scene';
    // Prefer a real control; otherwise walk up a few levels to the nearest short piece of text.
    const ctl = t.closest('button,a,[role="button"],[role="tab"],summary,label');
    if (ctl) { const s = clean(ctl.getAttribute('aria-label') || ctl.textContent); if (s) return short(s); }
    for (let e = t, i = 0; e && i < 4; e = e.parentElement, i++) {
      const s = clean(e.getAttribute('aria-label') || e.textContent);
      if (s && s.length <= 34) return short(s);
    }
    return 'the screen';
  }

  frame.addEventListener('load', () => {
    if (!cur) return;
    frameWrap.classList.remove('is-loading');
    try {
      const d = frame.contentDocument;
      if (!d) return;
      if (cur.ad) cur.ad.attach(frame.contentWindow, d);
      d.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
      d.addEventListener('pointerdown', (e) => {
        if (!cur) return;
        const label = labelOf(e.target);
        if (cur.ad && cur.ad.tap) cur.ad.tap(label);
        cur.events.push({ k: 'tap', t: now(), label });
        cur.labels.set(label, (cur.labels.get(label) || 0) + 1);
        setSeen(GENERIC.has(label) ? `tapped ${label}` : `tapped “${label}”`);
        { const n = cur.events.filter((x) => x.k === 'tap').length; railTaps.textContent = `${n} ${n === 1 ? 'tap' : 'taps'}`; }
      }, true);
      // Stories that drive their own scroll (wheel or touch) never overflow, so count bursts of movement as swipes.
      let lastMove = 0;
      const move = () => {
        if (!cur) return;
        const t = performance.now();
        if (t - lastMove > 700) { cur.swipes += 1; cur.events.push({ k: 'scroll', t: now(), label: 'swipe' }); setSeen('swiped through it'); }
        lastMove = t;
      };
      d.addEventListener('wheel', move, { capture: true, passive: true });
      d.addEventListener('touchmove', move, { capture: true, passive: true });
      d.addEventListener('scroll', (e) => {
        if (!cur) return;
        const el = e.target === d ? d.scrollingElement || d.documentElement : e.target;
        if (!el || el.scrollHeight == null) return;
        const max = el.scrollHeight - el.clientHeight;
        if (max < 80) return;
        const p = Math.min(1, Math.max(0, el.scrollTop / max));
        if (p > cur.maxScroll) cur.maxScroll = p;
        for (const m of [25, 50, 75, 100]) {
          if (p * 100 >= m && !cur.marks.has(m)) { cur.marks.add(m); cur.events.push({ k: 'scroll', t: now(), label: `${m}%` }); setSeen(`scrolled to ${m}%`); }
        }
      }, true);
    } catch { /* not same-origin: nothing to read */ }
  });

  // A Bagel slice reports each choice it records to its parent; use those too.
  addEventListener('message', (e) => {
    const m = e.data;
    if (!cur || e.source !== frame.contentWindow || !m || m.type !== 'bagel:signal') return;
    if (cur.ad) { cur.ad.signal(m); return; }
    if (['choice', 'dive', 'look', 'tune', 'step'].includes(m.kind)) { const label = String(m.value ?? m.id); cur.events.push({ k: 'choice', t: now(), label }); setSeen(`chose “${label}”`); }
  });

  function finish(c) {
    const ms = performance.now() - c.t0;
    const taps = c.events.filter((x) => x.k === 'tap').length;
    const ranked = [...c.labels].sort((a, b) => b[1] - a[1]);
    const v = {
      id: c.id, name: c.name, ms, events: c.events, taps, kinds: c.labels.size,
      top: ranked[0] ? ranked[0][0] : '', topN: ranked[0] ? ranked[0][1] : 0,
      back: ranked.filter(([l, n]) => n > 1 && !GENERIC.has(l)).map(([l]) => l),
      swipes: c.swipes, maxScroll: c.maxScroll, choices: c.events.filter((x) => x.k === 'choice').map((x) => x.label),
    };
    v.out = c.ad ? c.ad.result(v) : null;
    return v;
  }

  // ---------- the read-out ----------
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function line(parts) {
    const li = document.createElement('li');
    parts.forEach((p) => {
      if (typeof p === 'string') li.append(p);
      else { const b = document.createElement('b'); b.textContent = p.b; li.append(b); }
    });
    return li;
  }

  function setStat(row, it) {
    row.dt.textContent = it.label;
    const numeric = /^\d+$/.test(it.value);
    row.dd.classList.toggle('is-text', !numeric && it.value !== '—');
    row.dd.classList.toggle('is-none', it.value === '—');
    if (numeric) countTo(row.dd, Number(it.value), it.unit ? `<small>${it.unit}</small>` : '');
    else row.dd.textContent = it.value;
  }

  // What the experience itself means comes from its adapter (open-adapters.js). If there is nothing specific to say,
  // fall back to what any experience can show: time, taps and what was tapped.
  function generic(v) {
    const secs = Math.round(v.ms / 1000);
    const earlier = visits.length > 1 ? visits[visits.length - 2].name : '';
    const rows = [];
    if (v.taps === 0 && secs < 4) rows.push(['You opened ', { b: v.name }, ` and left after ${plural(secs, 'second')}. That tells us something too.`]);
    else rows.push(['You opened ', { b: v.name }, earlier ? `, after ${earlier},` : '', ` and stayed ${secs < 100 ? plural(secs, 'second') : `${Math.floor(secs / 60)} min ${secs % 60} s`}.`]);
    if (v.taps > 0) {
      const named = v.top && !GENERIC.has(v.top);
      if (v.top === 'the 3D scene') rows.push([`You tapped ${plural(v.taps, 'time')}, most on `, { b: 'the 3D scene' }, '.']);
      else if (named && v.kinds > 1) rows.push([`You tapped ${plural(v.taps, 'time')}, most on `, { b: `“${v.top}”` }, '.']);
      else if (named) rows.push(['You tapped ', { b: `“${v.top}”` }, v.taps > 1 ? ` ${plural(v.taps, 'time')}.` : '.']);
      else rows.push([`You tapped ${plural(v.taps, 'time')}.`]);
    } else if (secs >= 4) rows.push(['You didn’t tap anything. You ', { b: 'just looked' }, '.']);
    if (v.maxScroll > 0.05) rows.push(['You got ', { b: `${Math.round(v.maxScroll * 100)}%` }, ' of the way through.']);
    else if (v.swipes > 0) rows.push(['You ', { b: 'swiped' }, ` through it ${plural(v.swipes, 'time')}.`]);
    return {
      sentences: rows,
      stats: [
        { label: 'Time', value: secs < 100 ? String(secs) : `${Math.floor(secs / 60)}m ${secs % 60}s`, unit: secs < 100 ? ' s' : '' },
        { label: 'Taps', value: String(v.taps) },
        { label: 'Different things tapped', value: String(v.kinds) },
      ],
      viz: null,
      learn: 'Your team would see this for everyone who opens it: what they did, in what order, and where they stopped.',
      next: 'Look at where people slowed down, and start there.',
      email: `${cap(v.name)}: ${secs} s, ${plural(v.taps, 'tap')}${v.top && !GENERIC.has(v.top) ? `, most on “${v.top}”` : ''}.`,
      extra: null,
    };
  }

  // ---------- the reveal: a click report first, then what you actually told us ----------
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const mmss = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  let timers = [];
  let revealed = null;

  function renderViz(viz) {
    sawViz.replaceChildren();
    sawViz.hidden = !viz;
    if (!viz) return;
    sawViz.setAttribute('aria-label', `${viz.title}. ${viz.caption}`);
    sawViz.append(el('p', 'viz-k', viz.title));
    if (viz.kind === 'bars') {
      const max = Math.max(1, ...viz.items.map((i) => i.value));
      const row = el('div', 'bars');
      viz.items.forEach((it, i) => {
        const col = el('div', `bar${it.flag ? ' is-flag' : ''}`);
        col.style.setProperty('--h', `${it.value > 0 ? Math.max(8, (it.value / max) * 100) : 3}%`);
        col.style.setProperty('--i', i);
        col.append(el('span', 'bar-v', it.text || ' '));
        const well = el('span', 'bar-well');
        well.append(el('i', 'bar-fill'));
        col.append(well);
        const m = it.marks;
        if (m && (m.slips || m.asks)) {
          const dots = el('span', 'bar-dots');
          for (let k = 0; k < m.slips; k++) dots.append(el('i', 'dot slip'));
          for (let k = 0; k < m.asks; k++) dots.append(el('i', 'dot ask'));
          col.append(dots);
        }
        col.append(el('span', 'bar-l', it.label));
        col.title = it.name;
        row.append(col);
      });
      sawViz.append(row);
    } else if (viz.kind === 'training') {
      sawViz.append(trainingTeam(viz.data));
    } else if (viz.kind === 'readiness') {
      sawViz.append(readiness(viz.data));
    } else if (viz.kind === 'shelf') {
      const grid = el('div', 'shelf');
      viz.items.forEach((it, i) => {
        const t = el('div', `unit${it.count ? ' is-lit' : ''}`);
        t.style.setProperty('--i', i);
        t.append(el('b', 'unit-n', it.name), el('span', 'unit-w', it.what));
        if (it.count && it.seconds) t.append(el('span', 'unit-t', `${it.seconds} s in hand`));
        if (it.features.length) { const f = el('ul', 'unit-f'); it.features.slice(0, 3).forEach((x) => f.append(el('li', null, x))); t.append(f); } else t.append(el('span', 'unit-none', 'left alone'));
        grid.append(t);
      });
      sawViz.append(grid);
    }
    sawViz.append(el('figcaption', 'viz-c', viz.caption));
  }

  // The memo's picture: how ready a whole team is, by team or by name, and the sentence that caused the misreads.
  const STATE = { ready: ['Ready', '#25a583'], misread: ['Read it differently', '#ef767a'], blocked: ['Waiting on something', '#e8c26a'], disagree: ['Disagree', '#2f97c1'], unfinished: ['Didn’t finish', 'rgba(243, 240, 233, .34)'] };
  function segs(counts, total, states) {
    const bar = el('span', 'seg-bar');
    states.forEach((k, i) => {
      if (!counts[k]) return;
      const s = el('i', 'seg');
      s.style.setProperty('--w', `${(counts[k] / total) * 100}%`);
      s.style.setProperty('--c', STATE[k][1]);
      s.style.setProperty('--i', i);
      s.title = `${counts[k]} · ${STATE[k][0]}`;
      bar.append(s);
    });
    return bar;
  }
  function readiness(d) {
    const wrap = el('div', 'rd');
    const all = Object.fromEntries(d.states.map((k) => [k, d.people.filter((x) => x.state === k).length]));
    const head = el('div', 'rd-head');
    const big = el('p', 'rd-big');
    big.append(el('b', null, String(all.ready)), ` of ${d.total} ready for ${d.starts}`);
    const tog = el('div', 'rd-tog');
    tog.setAttribute('role', 'group');
    tog.setAttribute('aria-label', 'How to group the results');
    const views = {};
    const panes = {};
    [['team', 'By team'], ['name', 'By name']].forEach(([k, label], i) => {
      const bt = el('button', null, label);
      bt.type = 'button';
      bt.setAttribute('aria-pressed', String(i === 0));
      bt.addEventListener('click', () => { Object.keys(views).forEach((x) => { views[x].setAttribute('aria-pressed', String(x === k)); panes[x].hidden = x !== k; }); });
      views[k] = bt;
      tog.append(bt);
    });
    head.append(big, tog);
    wrap.append(head, segs(all, d.total, d.states));
    const legend = el('ul', 'rd-leg');
    d.states.forEach((k) => { const li = el('li'); const dot = el('i'); dot.style.background = STATE[k][1]; li.append(dot, `${all[k]} ${STATE[k][0].toLowerCase()}`); legend.append(li); });
    wrap.append(legend);

    // by team
    const team = el('div', 'rd-pane');
    d.teams.forEach((t) => {
      const row = el('div', 'rd-team');
      const top = el('div', 'rd-team-top');
      top.append(el('b', null, t.label), el('span', null, `${t.counts.ready} of ${t.n} ready`));
      if (t.you) top.querySelector('b').append(el('em', 'rd-you', 'you'));
      row.append(top, segs(t.counts, t.n, d.states));
      team.append(row);
    });
    panes.team = team;

    // by name: the people who need something first, the ready ones folded into one line
    const name = el('div', 'rd-pane');
    name.hidden = true;
    const need = d.people.filter((x) => x.state !== 'ready').sort((a, b) => d.states.indexOf(a.state) - d.states.indexOf(b.state));
    const ul = el('ul', 'rd-names');
    need.concat(d.people.filter((x) => x.you && x.state === 'ready')).forEach((x) => {
      const li = el('li', x.you ? 'is-you' : '');
      const dot = el('i');
      dot.style.background = STATE[x.state][1];
      const who = el('span', 'rd-who');
      who.append(el('b', null, x.name), el('small', null, d.teams.find((t) => t.id === x.team).label));
      li.append(dot, who, el('span', 'rd-why', x.why));
      ul.append(li);
    });
    name.append(ul);
    const fine = d.people.filter((x) => x.state === 'ready' && !x.you).length;
    name.append(el('p', 'rd-rest', `+ ${fine} more understood it first time and have nothing in the way.`));
    panes.name = name;
    wrap.append(team, name);

    // the sentence to fix
    if (d.claims.length) {
      wrap.append(el('p', 'rd-k', d.claims.length > 1 ? 'The sentences to fix' : 'The sentence to fix'));
      const fix = el('div', 'rd-fix');
      d.claims.forEach((c) => {
        const card = el('div', 'rd-claim');
        card.append(el('q', null, c.text));
        const meta = el('p', 'rd-meta');
        meta.append(el('b', null, `${c.n} of ${d.total}`), ` read this differently · part ${String(c.part).padStart(2, '0')}`);
        const th = el('p', 'rd-thought', c.thought.join('; '));
        const act = el('button', 'rd-act', `Resend this line to ${c.n}`);
        act.type = 'button';
        act.addEventListener('click', () => { act.textContent = `✓ Queued for ${c.n}`; act.disabled = true; });
        card.append(meta, th, act);
        if (c.you) card.classList.add('has-you');
        fix.append(card);
      });
      wrap.append(fix);
    }
    const w = Object.entries(d.wait);
    if (w.length) {
      const n = w.reduce((a, [, v]) => a + v, 0);
      const box = el('p', 'rd-wait');
      box.append(el('b', null, `${n} ${n === 1 ? 'is' : 'are'} waiting on something, not on wording.`), ` ${w.map(([k, v]) => `${v} on ${k}`).join(', ')}. Rewriting the memo would not help ${n === 1 ? 'them' : 'them'}.`);
      wrap.append(box);
    }
    const rec = el('p', 'rd-rec');
    rec.append(el('b', null, `${d.total - all.unfinished} of ${d.total}`), ` have an answer on file, ${all.unfinished} outstanding. It is also the record that people understood, not only that they opened it.`);
    wrap.append(rec);
    return wrap;
  }

  // The training's picture: how many of a team can do the job, where the training itself fails, and who needs what.
  const TSTATE = { ready: ['Ready for a shift', '#25a583'], nearly: ['One more go', '#e8c26a'], coaching: ['Needs coaching', '#ef767a'], unfinished: ['Didn’t finish', 'rgba(243, 240, 233, .34)'] };
  function trainingTeam(d) {
    const wrap = el('div', 'tt');
    const counts = { ready: 0, nearly: 0, coaching: 0 };
    d.people.filter((p) => !p.you).forEach((p) => { counts[p.state] += 1; });
    const head = el('div', 'rd-head');
    const big = el('p', 'rd-big');
    big.append(el('b', null, String(d.ready)), ` of ${d.n} ready for a shift`);
    const tog = el('div', 'rd-tog');
    tog.setAttribute('role', 'group');
    tog.setAttribute('aria-label', 'How to group the results');
    const views = {};
    const panes = {};
    [['step', 'Where it fails'], ['who', 'Who needs what']].forEach(([k, label], i) => {
      const bt = el('button', null, label);
      bt.type = 'button';
      bt.setAttribute('aria-pressed', String(i === 0));
      bt.addEventListener('click', () => { Object.keys(views).forEach((x) => { views[x].setAttribute('aria-pressed', String(x === k)); panes[x].hidden = x !== k; }); });
      views[k] = bt;
      tog.append(bt);
    });
    head.append(big, tog);
    const bar = el('span', 'seg-bar');
    ['ready', 'nearly', 'coaching'].forEach((k, i) => {
      if (!counts[k]) return;
      const sg = el('i', 'seg');
      sg.style.setProperty('--w', `${(counts[k] / d.n) * 100}%`);
      sg.style.setProperty('--c', TSTATE[k][1]);
      sg.style.setProperty('--i', i);
      bar.append(sg);
    });
    const legend = el('ul', 'rd-leg');
    ['ready', 'nearly', 'coaching'].forEach((k) => { const li = el('li'); const dot = el('i'); dot.style.background = TSTATE[k][1]; li.append(dot, `${counts[k]} ${TSTATE[k][0].toLowerCase()}`); legend.append(li); });
    // what a completion report would have said, set against what was seen
    const vs = el('div', 'tt-vs');
    const l = el('p');
    l.append(el('small', null, 'A completion report would say'), el('b', null, `${d.n} of ${d.n} done ✓`));
    const r = el('p', 'is-real');
    r.append(el('small', null, 'What we saw'), el('b', null, `${d.ready} of ${d.n} can make the drink`));
    vs.append(l, r);
    wrap.append(head, bar, legend, vs);

    // where the training fails
    const stepPane = el('div', 'rd-pane');
    d.steps.forEach((st) => {
      const row = el('div', `tt-step${st.id === d.worst ? ' is-worst' : ''}`);
      const top = el('div', 'tt-top');
      const nm = el('b', null, st.name);
      if (st.id === d.worst) nm.append(el('em', 'rd-you', 'fix this first'));
      top.append(nm, el('span', null, `${st.hes} of ${d.n} stumbled`));
      const meter = el('span', 'tt-meter');
      const fill = el('i');
      fill.style.setProperty('--w', `${Math.max(3, (st.hes / d.n) * 100)}%`);
      meter.append(fill);
      const meta = el('div', 'tt-meta');
      meta.append(el('span', null, `${(st.med / 1000).toFixed(1)} s median`));
      if (st.you) {
        const diff = (st.you.ms - st.med) / 1000;
        const slow = diff > Math.max(2, st.med / 1000 * 0.3) || st.you.slips > 0;
        meta.append(el('span', `tt-you ${slow ? 'is-slow' : 'is-ok'}`, `You ${(st.you.ms / 1000).toFixed(1)} s${st.you.slips ? ` · ${st.you.slips} slip${st.you.slips > 1 ? 's' : ''}` : ''}`));
      }
      row.append(top, meter, meta);
      if (st.id === d.worst) {
        const bits = [];
        if (st.slip) bits.push(`Most common slip: ${st.slip.label.toLowerCase()} (${st.slip.n} of ${d.n}).`);
        if (st.ask) bits.push(`Most asked here: “${st.ask.label}” (${st.ask.n}).`);
        if (bits.length) row.append(el('p', 'tt-detail', bits.join(' ')));
      }
      stepPane.append(row);
    });
    panes.step = stepPane;

    // who needs what
    const who = el('div', 'rd-pane');
    who.hidden = true;
    const ul = el('ul', 'rd-names tt-names');
    d.people.forEach((p) => {
      const li = el('li', p.you ? 'is-you' : '');
      const dot = el('i');
      dot.style.background = TSTATE[p.state][1];
      const nameEl = el('span', 'rd-who');
      nameEl.append(el('b', null, p.name), el('small', null, p.score === null ? '—' : `${p.score}/100`));
      li.append(dot, nameEl, el('span', 'rd-why', p.why.charAt(0).toUpperCase() + p.why.slice(1)), el('span', 'tt-act', p.action));
      ul.append(li);
    });
    who.append(ul);
    panes.who = who;
    wrap.append(stepPane, who);

    // the fix, and what people asked
    const notes = el('div', 'tt-notes');
    const fixN = el('p', 'rd-wait');
    fixN.append(el('b', null, 'Fix the training, not the people. '), d.fix);
    notes.append(fixN);
    if (d.ask) {
      const q = el('p', 'rd-rec');
      q.append(el('b', null, `${d.ask.total} questions to the coach. `), `“${d.ask.label}” was asked most (${d.ask.n}).${d.ask.atWorst ? ` ${d.ask.atWorst.n} of them at “${d.steps.find((x) => x.id === d.worst).name}”, where the training does not say why it matters.` : ''}`);
      notes.append(q);
    }
    wrap.append(notes);
    return wrap;
  }

  function setPhase(p) { sawCard.dataset.phase = p; }
  const stages = () => $$('[data-stg]', sawCard);
  function stageOn(n) { stages().forEach((e) => e.classList.toggle('is-on', Number(e.dataset.stg) <= n)); }

  // The sequence: the ordinary report, a beat, then the read-out arrives in pieces. Click the card to skip to the end.
  function play() {
    timers.forEach(clearTimeout);
    timers = [];
    if (reduce) { setPhase('done'); stageOn(9); sawTitle.innerHTML = 'Here is what <em>we saw</em>.'; return; }
    setPhase('ordinary');
    stageOn(0);
    sawTitle.innerHTML = 'What a click <em>would have said</em>.';
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    at(2600, () => { setPhase('reveal'); sawTitle.innerHTML = 'Here is what <em>we saw</em>.'; stageOn(1); });
    at(4400, () => stageOn(2));
    at(5600, () => stageOn(3));
    at(6500, () => stageOn(4));
    at(7300, () => { setPhase('done'); stageOn(9); });
  }
  function skip() { timers.forEach(clearTimeout); timers = []; setPhase('done'); stageOn(9); sawTitle.innerHTML = 'Here is what <em>we saw</em>.'; }
  sawCard.addEventListener('click', (e) => { if (sawCard.dataset.phase === 'ordinary' || sawCard.dataset.phase === 'reveal') { if (!e.target.closest('a,button')) skip(); } });
  sawReplay.addEventListener('click', () => { if (revealed) play(); });

  // Start the sequence only once the card is actually in view, so the reveal is not wasted offscreen.
  let pendingPlay = null;
  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && pendingPlay) { const f = pendingPlay; pendingPlay = null; f(); }
  }, { threshold: 0.3 }).observe(sawCard);

  function render(v) {
    const out = v.out || generic(v);
    const secs = Math.round(v.ms / 1000);
    revealed = out;
    sawLines.replaceChildren(...out.sentences.slice(0, 4).map((parts, i) => { const li = line(parts); li.style.setProperty('--i', i); return li; }));
    sawFrom.textContent = `Read-out · ${cap(v.name)} · just now`;
    out.stats.forEach((it, i) => setStat(statRows[i], it));
    renderViz(out.viz);
    sawLearnText.textContent = out.learn;
    sawMoveText.textContent = out.next;

    // The usual report: what a click-based tool would have recorded for the same visit.
    sawOrdText.replaceChildren(
      ...[['Sessions', '1'], ['Time on page', mmss(secs)], ['Clicks', String(v.taps)], ['Form fills', '0'], ['Visitor', 'unknown']].map(([k, val]) => {
        const d = el('span', 'ord-i');
        d.append(el('i', null, k), el('b', null, val));
        return d;
      }),
    );

    const total = Math.max(v.ms, 1000);
    sawTrack.dataset.start = '0 s';
    sawTrack.dataset.end = `${secs} s`;
    sawTrack.replaceChildren(...v.events.slice(0, 160).map((ev, i) => {
      const t = document.createElement('i');
      t.className = `tick ${ev.k}`;
      t.style.left = `${Math.min(99.5, (ev.t / total) * 100)}%`;
      t.style.setProperty('--i', i);
      return t;
    }));

    // What reaches the closing section: the line the read-out ends on, and an email line the visitor can choose to include.
    summary = `${out.email} Suggested next move: ${out.next}`;
    talkEchoText.textContent = out.learn;
    talkEchoNext.textContent = out.next;
    talkEcho.hidden = false;
    talkOpt.hidden = false;
    if (talkWith) talkWith.checked = true;

    const opened = new Set(visits.map((x) => x.id));
    const links = [];
    if (out.extra) {
      const x = document.createElement('a');
      x.href = '#';
      x.textContent = `${out.extra.label} ↗`;
      x.addEventListener('click', (e) => { e.preventDefault(); open({ exp: 'extra', name: out.extra.name, src: out.extra.src, shape: out.extra.shape }, x, true); });
      links.push(x);
    }
    cards.filter((c) => !opened.has(c.dataset.exp)).forEach((c) => {
      const a = document.createElement('a');
      a.href = '#open';
      a.textContent = `Try ${c.dataset.name} ↑`;
      a.addEventListener('click', (e) => { e.preventDefault(); lastCard = c; open(specOf(c), a); });
      links.push(a);
    });
    const go = document.createElement('a');
    go.className = 'primary';
    go.href = '#talk';
    go.textContent = 'Get this for your offer ↓';
    sawNext.replaceChildren(...links, go);
    sawNext.hidden = false;

    sawCard.dataset.empty = 'false';
    // Show the ordinary report right away (the card is still offscreen), and start the sequence when it is in view.
    setPhase(reduce ? 'done' : 'ordinary');
    stageOn(reduce ? 9 : 0);
    sawTitle.innerHTML = reduce ? 'Here is what <em>we saw</em>.' : 'What a click <em>would have said</em>.';
    timers.forEach(clearTimeout);
    pendingPlay = reduce ? null : play;
    if (reduce) play();
  }

  function countTo(el, to, suffix) {
    if (reduce || to === 0) { el.innerHTML = `${to}${suffix}`; return; }
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / 800);
      const e = 1 - Math.pow(1 - p, 4);
      el.innerHTML = `${Math.round(to * e)}${suffix}`;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- the contact line ----------
  if (talk) {
    talk.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = talk.elements.body.value.trim();
      const body = [text, talkWith && talkWith.checked && summary ? `(What I did on your page: ${summary})` : ''].filter(Boolean).join('\n\n');
      const parts = [['subject', 'What we need to learn']];
      if (body) parts.push(['body', body]);
      // URLSearchParams would write spaces as "+", which mail apps show literally; encode by hand.
      location.href = 'mailto:hello@wiskers.click?' + parts.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    });
  }

  // ---------- depth: the three cards drift at different speeds ----------
  const items = $$('.open-row li');
  const depth = [26, -12, 52];
  let raf = 0;
  function drift() {
    raf = 0;
    if (reduce || innerWidth <= 860) return;
    const vh = innerHeight;
    items.forEach((li, i) => {
      const r = li.getBoundingClientRect();
      const c = (r.top + r.height / 2 - vh / 2) / vh;
      li.style.setProperty('--py', `${(c * depth[i]).toFixed(1)}px`);
    });
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(drift); };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  queue();
}
