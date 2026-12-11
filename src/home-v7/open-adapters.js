// What each demo can honestly tell the person who ran it. One adapter per experience.
//
// The generic listener in open.js only knows taps and scrolling. These adapters know what the experience itself means:
//   memo      reads the memo's own state (points opened, how long on each, the check, which wrong answer, how long to decide)
//   training  reads the signals the training reports (steps with times, slips, coach questions)
//   ad        reads the signals the product ad reports (which machine was picked up, which detail was tapped)
// Each result() returns the same shape:
//   sentences  up to four lines about what the person did and what it shows
//   stats      three big numbers (or short words)
//   viz        one picture that suits the experience: bars or a shelf
//   learn      what the team would know that a click would not have told them
//   next       the move the team would make next
//   email      one line the visitor can choose to include in an email
//   extra      an optional link to a team-level view
// Nothing is stored or sent; all of it runs in the visitor's own tab. Everything here is observed or derived from what was
// observed, and says so: no guessing at what someone meant.

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const fmtSecs = (s) => (s < 100 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
const ord = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const b = (t) => ({ b: t });
const secsOf = (ms) => Math.round(ms / 1000);

// ---------------------------------------------------------------- memo
export function memoAdapter(api) {
  let tiles = [];
  let titles = [];
  let dwell = [];
  let timer = 0;
  let last = 0;
  let current = -1;
  const read = new Set();
  const expandedBefore = [];
  const closedOnce = new Set();
  let reopens = 0;
  let wrong = 0;
  let rightOn = 0;
  const wrongTexts = [];
  let checkOpenedAt = 0;
  let firstAnswerAt = 0;
  let tests = null;
  let options = [];

  fetch('/practice/memo-internal/data/handover.json').then((r) => r.json()).then((j) => {
    tests = typeof j.tests === 'number' ? j.tests : null;
    options = (j.check && j.check.options) || [];
  }).catch(() => {});

  const titleOf = (t) => (t.querySelector('.tile-head')?.getAttribute('aria-label') || '').replace(/^\d+\.\s*/, '').replace(/,\s*(locked.*|read|not opened yet)$/i, '').trim();
  const optText = (el) => (el.querySelector('span')?.textContent || el.textContent || '').trim();

  function tick(doc) {
    // The memo builds its points after the page loads, so look again until they are there.
    if (!tiles.length) {
      tiles = [...doc.querySelectorAll('.tile')];
      if (!tiles.length) return;
      titles = tiles.map(titleOf);
      dwell = tiles.map(() => 0);
      last = performance.now();
    }
    const now = performance.now();
    const dt = now - last;
    last = now;
    const total = tiles.length - 1;
    tiles.forEach((t, i) => {
      const expanded = t.querySelector('.tile-head')?.getAttribute('aria-expanded') === 'true';
      if (expandedBefore[i] && !expanded) closedOnce.add(i);
      if (!expandedBefore[i] && expanded && closedOnce.has(i)) { reopens += 1; api.emit('choice', `went back to ${titles[i]}`); }
      expandedBefore[i] = expanded;
      if (t.dataset.state === 'read' && !read.has(i)) {
        read.add(i);
        current = i;
        if (i === total) checkOpenedAt = api.now();
        else api.emit('choice', `read ${titles[i]}`);
      }
    });
    // Time counts for the point the reader has most recently opened, until they open the next one (points stay open behind them).
    if (current >= 0 && current < total) dwell[current] += dt;
    doc.querySelectorAll('.is-check .opt.wrong').forEach((el) => {
      const t = optText(el);
      if (!wrongTexts.includes(t)) {
        wrongTexts.push(t);
        wrong = wrongTexts.length;
        if (!firstAnswerAt) firstAnswerAt = api.now();
        api.emit('choice', 'answered the check wrong');
      }
    });
    if (!rightOn && doc.querySelector('.is-check .opt.right')) {
      rightOn = wrongTexts.length + 1;
      if (!firstAnswerAt) firstAnswerAt = api.now();
      api.emit('choice', 'answered the check right');
    }
  }

  return {
    attach(win, doc) {
      last = performance.now();
      clearInterval(timer);
      timer = setInterval(() => tick(doc), 300);
    },
    stop(doc) { clearInterval(timer); if (doc) { try { tick(doc); } catch { /* frame already gone */ } } },
    signal() {},
    result(v) {
      if (!tiles.length) return null;
      const total = tiles.length - 1; // the last tile is the check
      const readN = [...read].filter((i) => i < total).length;
      const secs = secsOf(v.ms);
      const stopped = tiles.findIndex((t, i) => i < total && t.dataset.state !== 'read');
      const status = rightOn === 1 ? 'aligned' : rightOn > 1 ? 'nudge' : 'not';
      const first = options.find((o) => o.text === wrongTexts[0]);
      const reveal = first && first.reveals ? first.reveals.replace(/^thinks\b/, 'thought') : '';
      const latency = firstAnswerAt && checkOpenedAt ? Math.max(0, firstAnswerAt - checkOpenedAt) : 0;
      let top = -1;
      dwell.forEach((d, i) => { if (i < total && d > 2500 && (top < 0 || d > dwell[top])) top = i; });
      const flag = tests !== null && wrong > 0 ? tests : -1;

      const sentences = [];
      if (readN === 0) sentences.push(['You opened the memo and ', b('went no further'), '.']);
      else if (!rightOn && wrong === 0) sentences.push(['You ', b(`stopped at point ${stopped + 1}`), ' and never reached the check.']);
      else if (status === 'aligned') sentences.push(['You’re ', b('aligned'), '. First time.']);
      else if (status === 'nudge') sentences.push(['You got there, but ', b('needed a second go'), '.']);
      else sentences.push(['You’re ', b('not aligned yet'), '.']);
      if (reveal) sentences.push(['You ', b(reveal), '.']);
      if (latency > 0) sentences.push(latency > 5000 ? ['You paused ', b(`${secsOf(latency)} seconds`), ' before answering.'] : ['You answered in ', b(`${secsOf(latency) || 1} seconds`), '.']);
      if (reopens > 0) sentences.push(['You went back and ', b('re-read a point'), '.']);
      else if (top >= 0 && sentences.length < 4) sentences.push(['You spent longest on ', b(`“${titles[top]}”`), '.']);

      let learn;
      if (readN === 0) learn = 'This reader opened it and went no further. Your team would know the memo did not land, instead of assuming it did.';
      else if (!rightOn && wrong === 0) learn = `This reader stopped at point ${stopped + 1}, “${titles[stopped]}”. Your team would know exactly where it lost them.`;
      else if (status === 'aligned') learn = 'This reader understood it first time. Your team would see a clear “understood” and have nothing to chase.';
      else if (reveal) learn = `This reader read everything and still ${reveal}. Your team would see what they got wrong, not just that they did.`;
      else learn = 'Your team would see who read it, who understood it, and which point needs saying again.';

      let next;
      if (status === 'aligned') next = 'Nothing to chase. Move on to the next reader.';
      else if (first && first.resend && flag >= 0) next = `Resend point ${flag + 1}, “${titles[flag]}”, to this reader. Lead with: ${first.resend}`;
      else if (stopped >= 0 && readN > 0) next = `Nudge them to finish. They stopped at point ${stopped + 1}, “${titles[stopped]}”.`;
      else next = 'Resend the memo with a one-line summary at the top.';

      return {
        sentences: sentences.slice(0, 4),
        stats: [
          { label: 'Alignment', value: status === 'aligned' ? 'Aligned' : status === 'nudge' ? 'After a nudge' : 'Not yet' },
          { label: 'Points read', value: String(readN), unit: ` of ${total}` },
          { label: 'Time to answer', value: latency ? String(secsOf(latency) || 1) : '—', unit: latency ? ' s' : '' },
        ],
        viz: {
          kind: 'bars',
          title: 'Time on each point',
          items: titles.slice(0, total).map((t, i) => ({ label: String(i + 1), name: t, value: dwell[i] / 1000, text: `${secsOf(dwell[i])} s`, flag: i === flag })),
          caption: flag >= 0 ? `Point ${flag + 1} is flagged: this is the one the answer missed.` : 'Longer bars are where the reader stayed.',
        },
        learn,
        next,
        email: `Memo: ${status === 'aligned' ? 'aligned first time' : status === 'nudge' ? 'aligned after a second go' : 'not aligned yet'}; read ${readN} of ${total} points in ${fmtSecs(secs)}${reveal ? `; ${reveal}` : ''}.`,
        extra: null,
      };
    },
  };
}

// ---------------------------------------------------------------- training
const ORDER = ['dock', 'cup', 'brew', 'steam', 'pour'];
const STEP = { dock: 'Lock the portafilter in', cup: 'Put the cup under the head', brew: 'Press the brew button', steam: 'Steam the milk', pour: 'Pour the milk' };
const SHORT = { dock: 'Lock it in', cup: 'Place the cup', brew: 'Brew', steam: 'Steam', pour: 'Pour' };
const MISTAKE = { 'no-pf': 'brewed with no portafilter', 'no-cup': 'brewed with no cup', 'other-group': 'pressed the right-group button', 'steam-air': 'steamed with no jug', 'cold-milk': 'poured cold milk' };
const ASK = { next: 'What’s next?', why: 'Why does this matter?', stuck: 'I’m stuck' };
const askLabel = (id) => { const k = Object.keys(ASK).find((x) => String(id).toLowerCase().includes(x)); return k ? ASK[k] : 'a question of their own'; };
const RUNS = 'wiskers.coffee.runs';
const savedRuns = () => { try { return JSON.parse(localStorage.getItem(RUNS) || '[]').length; } catch { return 0; } };

export function trainingAdapter(api) {
  const done = {};
  const slips = [];
  const signalAsks = [];
  const tapAsks = [];
  let firstMove = 0;
  const baseline = savedRuns();
  const stepNow = () => ORDER[Math.min(Object.keys(done).length, 4)];
  const touched = () => { if (!firstMove) firstMove = api.now(); };

  return {
    attach() {},
    stop() {},
    // The guided mode the demo opens in reports steps and mistakes, but not coach questions (only the scored mode does),
    // so the three coach prompts are also read from the taps themselves.
    tap(label) {
      touched();
      const t = label.toLowerCase().replace(/[’']/g, '\'');
      const hit = t.startsWith('what\'s next') ? ASK.next : t.startsWith('why does this') ? ASK.why : t.startsWith('i\'m stuck') ? ASK.stuck : '';
      if (hit) { tapAsks.push({ label: hit, step: stepNow() }); api.emit('choice', `asked the coach: ${hit}`); }
    },
    signal(m) {
      const id = String(m.id || '');
      const val = String(m.value ?? '');
      if (m.kind === 'choice' && id.startsWith('step-')) {
        touched();
        const k = id.slice(5);
        const ms = Number((/done\s+(\d+)\s*ms/.exec(val) || [])[1] || 0);
        if (STEP[k] && !(k in done)) { done[k] = ms; api.emit('choice', `finished ${STEP[k]}`); }
      } else if (m.kind === 'choice' && id.startsWith('mistake-')) {
        touched();
        const k = id.slice(8);
        slips.push({ why: MISTAKE[k] || 'slipped', step: ORDER.includes(val) ? val : stepNow() });
        api.emit('choice', 'slipped');
      } else if (m.kind === 'choice' && id === 'coach-ask') {
        signalAsks.push({ label: askLabel(val), step: stepNow() });
      }
    },
    result(v) {
      const asks = signalAsks.length ? signalAsks : tapAsks;
      const keys = ORDER.filter((k) => k in done);
      if (!keys.length && !asks.length && !slips.length) return null;
      // Never report less time than the steps themselves add up to.
      const secs = Math.max(secsOf(v.ms), secsOf(keys.reduce((a, k) => a + done[k], 0)));
      const slipsBy = (k) => slips.filter((x) => x.step === k).length;
      const asksBy = (k) => asks.filter((x) => x.step === k).length;
      const all = keys.length === 5;
      const score = all ? Math.max(0, 100 - 10 * slips.length - 5 * asks.length) : null;
      const ready = score !== null && score >= 90;
      // The step that gave the most trouble: most slips, then most questions, then the slowest.
      const hard = (keys.length ? keys : ORDER.filter((k) => slipsBy(k) || asksBy(k))).reduce((a, k) => {
        if (!a) return k;
        const sa = slipsBy(a) * 1000 + asksBy(a) * 100 + (done[a] || 0) / 100;
        const sk = slipsBy(k) * 1000 + asksBy(k) * 100 + (done[k] || 0) / 100;
        return sk > sa ? k : a;
      }, '');
      const stuck = asks.filter((x) => x.label === ASK.stuck).length;
      const sentences = [];
      if (all) sentences.push(['You made the ', b('whole latte'), ` in ${fmtSecs(secs)}: `, b(ready ? 'ready for a shift' : 'not ready for a shift yet'), '.']);
      else if (keys.length) sentences.push(['You finished ', b(`${keys.length} of 5`), ' steps.']);
      else sentences.push(['You didn’t finish a step in ', b(fmtSecs(secs)), '.']);
      if (hard) sentences.push(['You struggled most with ', b(`“${STEP[hard]}”`), done[hard] ? `: ${(done[hard] / 1000).toFixed(1)} s${slipsBy(hard) ? ` and ${plural(slipsBy(hard), 'slip')}` : ''}.` : '.']);
      if (asks.length) { const at = asks[0].step; sentences.push(['You asked for help ', b(plural(asks.length, 'time')), `, first at “${STEP[at]}”${stuck ? `, and said “I’m stuck”` : ''}.`]); }
      else if (keys.length) sentences.push(['You didn’t ask for help ', b('once'), '.']);
      if (firstMove > 5000) sentences.push(['You looked around for ', b(`${secsOf(firstMove)} seconds`), ' before your first move.']);

      const hardName = hard ? STEP[hard] : '';
      const newRun = savedRuns() > baseline;
      return {
        sentences: sentences.slice(0, 4),
        stats: [
          { label: 'Steps done', value: String(keys.length), unit: ' of 5' },
          { label: 'Struggled on', value: hard ? SHORT[hard] : '—' },
          { label: 'Score', value: score !== null ? String(score) : '—', unit: score !== null ? ' / 100' : '' },
        ],
        viz: {
          kind: 'bars',
          title: 'Time on each step',
          items: ORDER.map((k) => ({ label: SHORT[k], name: STEP[k], value: (done[k] || 0) / 1000, text: k in done ? `${(done[k] / 1000).toFixed(1)} s` : '', flag: k === hard && (slipsBy(k) || asksBy(k) || keys.length > 1), marks: { slips: slipsBy(k), asks: asksBy(k) } })),
          caption: 'Coral dots are slips. Blue dots are questions to the coach. The flagged step gave the most trouble.',
        },
        learn: hardName ? `For you it was “${hardName}”. A trainer sees this for a whole team at once: where people struggle, the most common slip, and who is ready for a shift.` : 'A trainer sees this for a whole team at once: where people struggle, the most common slip, and who is ready for a shift.',
        next: ready ? 'Put them on the rota. They made the whole drink with almost no help.' : hardName ? `Give them 30 more seconds of practice on “${hardName}” before their next shift.` : 'Let them finish the drink, then read where they slowed down.',
        email: `Training: ${keys.length} of 5 steps in ${fmtSecs(secs)}${score !== null ? `, score ${score}/100` : ''}${hardName ? `, struggled on “${hardName}”` : ''}, asked for help ${plural(asks.length, 'time')}.`,
        extra: { label: newRun ? 'See your run in a team of 12' : 'See a trainer’s view of a team of 12', src: '/practice/espresso/results.html?example', shape: 'wide', name: 'the trainer’s view' },
      };
    },
  };
}

// ---------------------------------------------------------------- product ad ("Dollop: six little machines")
const MACHINE = { kettle: ['Whistle', 'kettle'], toaster: ['Pop', 'toaster'], mixer: ['Whirl', 'mixer'], blender: ['Zing', 'blender'], coffee: ['Drip', 'coffee maker'], moka: ['Puff', 'moka pot'] };

export function adAdapter(api) {
  const dives = [];
  const seq = []; // each time a different machine is in hand
  const dwell = {};
  let shown = '';
  let lastT = 0;
  let timer = 0;
  const NAME = Object.fromEntries(Object.entries(MACHINE).map(([id, [name]]) => [name, id]));
  const names = Object.keys(NAME);

  return {
    attach(win, doc) {
      // The slice shows a developer scroll readout in its corner; it is not part of the experience.
      const hide = () => doc.querySelectorAll('body *').forEach((e) => { if (!e.children.length && /^\d+px\s*·\s*\d+%$/.test(e.textContent.trim())) e.style.display = 'none'; });
      hide();
      new MutationObserver(hide).observe(doc.body, { childList: true, subtree: true, characterData: true });
      // A machine in hand shows its name card, so the page can tell which one is picked up and for how long.
      lastT = performance.now();
      clearInterval(timer);
      timer = setInterval(() => {
        const now = performance.now();
        if (shown) dwell[shown] = (dwell[shown] || 0) + (now - lastT);
        lastT = now;
        const text = doc.body ? doc.body.innerText : '';
        const nm = names.find((n) => new RegExp(`\\b${n}\\b`).test(text));
        const m = nm ? NAME[nm] : '';
        if (m !== shown) { shown = m; if (m) { seq.push(m); api.emit('choice', `picked up the ${m}`); } }
      }, 300);
    },
    stop() { clearInterval(timer); },
    signal(m) {
      if (m.kind !== 'dive') return;
      const [machine, part] = String(m.id || '').split(':');
      if (!MACHINE[machine]) return;
      dives.push({ machine, part: part || '', note: String(m.value ?? '').trim(), t: api.now() });
      api.emit('choice', `looked at ${machine} ${part}`);
    },
    result(v) {
      const secs = secsOf(v.ms);
      const touched = [...new Set([...seq, ...dives.map((d) => d.machine)])];
      const unitsOf = (k) => dives.filter((d) => d.machine === k);
      const shelf = (extra = {}) => Object.entries(MACHINE).map(([id, [name, what]]) => ({ id, name, what, seconds: secsOf(dwell[id] || 0), features: [...new Set(unitsOf(id).map((d) => d.note || d.part))], count: touched.includes(id) ? 1 : 0, ...extra }));
      if (!touched.length) {
        return {
          sentences: [['You looked for ', b(fmtSecs(secs)), ' but ', b('didn’t pick anything up'), '.'], ['That is all an ordinary ad would know about you, too.']],
          stats: [{ label: 'Machines picked up', value: '0', unit: ' of 6' }, { label: 'Details tapped', value: '0' }, { label: 'Most interest', value: '—' }],
          viz: { kind: 'shelf', title: 'The six machines', items: shelf(), caption: 'Nothing lit up. Nothing was picked up.' },
          learn: 'Without a choice, your team would know only that someone looked. This is why the experience asks you to pick one up.',
          next: 'Follow up on the whole range, or try a different first screen. There is nothing here to build on.',
          email: `Product ad: looked for ${fmtSecs(secs)}, picked nothing up.`,
          extra: null,
        };
      }
      const firstM = seq[0] || dives[0].machine;
      // Most interest: the most time in hand, then the most details tapped.
      const topM = touched.reduce((a, k) => ((dwell[k] || 0) + unitsOf(k).length * 4000 > (dwell[a] || 0) + unitsOf(a).length * 4000 ? k : a), touched[0]);
      const untouched = Object.keys(MACHINE).filter((k) => !touched.includes(k));
      const back = touched.find((k) => seq.filter((x) => x === k).length > 1);
      const nm = (k) => `${MACHINE[k][0]} ${MACHINE[k][1]}`;
      const topParts = [...new Set(unitsOf(topM).map((d) => d.part))];
      const topNotes = [...new Set(unitsOf(topM).map((d) => d.note).filter(Boolean))];
      const topSecs = secsOf(dwell[topM] || 0);

      const sentences = [['You picked up the ', b(nm(firstM)), ' first.']];
      if (topParts.length) sentences.push(['You tapped in on the ', b(list(topParts.slice(0, 3))), ` of the ${MACHINE[topM][1]}${topSecs >= 3 ? `, and stayed ${topSecs} seconds` : ''}.`]);
      else sentences.push(['You didn’t tap a single ', b('detail'), '.']);
      if (untouched.length) sentences.push(['You left ', b(`${untouched.length} of the 6`), ' alone: ', untouched.slice(0, 3).map((k) => MACHINE[k][1]).join(', '), untouched.length > 3 ? ' and more.' : '.']);
      if (back) sentences.push(['You went back to the ', b(MACHINE[back][1]), '.']);

      return {
        sentences: sentences.slice(0, 4),
        stats: [
          { label: 'Machines picked up', value: String(touched.length), unit: ' of 6' },
          { label: topSecs >= 1 ? `Time with the ${MACHINE[topM][1]}` : 'Details tapped', value: topSecs >= 1 ? String(topSecs) : String(dives.length), unit: topSecs >= 1 ? ' s' : '' },
          { label: 'Most interest', value: MACHINE[topM][0] },
        ],
        viz: { kind: 'shelf', title: 'The six machines', items: shelf(), caption: 'Lit machines were picked up, with the time spent and the details tapped. The rest were left alone.' },
        learn: `This is a lead with a product in mind: the ${MACHINE[topM][1]}${topParts.length ? `, and its ${list(topParts.slice(0, 3))}` : ''}. ${untouched.length ? `The other ${untouched.length} did nothing for them. ` : ''}A banner would have recorded one view.`,
        next: `Open the follow-up with the ${MACHINE[topM][1]}${topNotes.length ? ` and quote what they looked at: “${topNotes[0]}”` : ''}.`,
        email: `Product ad: picked up ${list(touched.map((k) => `the ${MACHINE[k][1]}`))}${topNotes.length ? `; looked at “${topNotes[0]}”` : ''}; left ${untouched.length} of 6 alone.`,
        extra: null,
      };
    },
  };
}

export const adapters = { memo: memoAdapter, training: trainingAdapter, ad: adAdapter };
