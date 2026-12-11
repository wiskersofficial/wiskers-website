// What each demo can honestly tell the person who ran it. One adapter per experience.
//
// The generic listener in open.js only knows taps and scrolling. These adapters know what the experience itself means:
//   memo      reads the memo's own state (role, time on each part, the answers, what is in the reader's way) and sets it in a team of 40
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
// The memo page keeps what the reader did in window.__memo (role, time on each part, answers, what is in their way).
// The picture around it is an invented team of 40: the reader's own row is real, the other 39 are made up and labelled as such.
const STATE_ORDER = ['ready', 'misread', 'blocked', 'disagree', 'unfinished'];
const BLOCK_WHY = { template: 'waiting on the template', time: 'no time for it', how: 'not sure how to do it', disagree: 'disagrees with part of it' };
const BLOCK_SHORT = { none: 'Nothing', template: 'The template', time: 'Time', how: 'Not sure how', disagree: 'Disagree' };
const thinks = (s) => String(s || '').replace(/^thought\b/, 'thinks');

export function memoAdapter(api) {
  let win = null;
  let snap = null;
  let memo = null;
  fetch('/practice/memo/data/handover.json').then((r) => r.json()).then((j) => { memo = j; }).catch(() => {});
  const read = () => { try { return win.__memo.snapshot(); } catch { return null; } };

  return {
    attach(w) { win = w; },
    stop() { snap = read() || snap; },
    // Only the timeline and the pulse: the meaning is kept back for the read-out.
    signal(m) {
      const id = String(m.id || '');
      const val = String(m.value ?? '');
      if (m.kind === 'choice' && id === 'role') api.emit('choice', `picked ${val}`);
      else if (m.kind === 'choice' && id === 'answer') api.emit('choice', val.startsWith('right') ? 'answered right' : 'answered wrong');
      else if (m.kind === 'choice' && id === 'in-the-way') api.emit('choice', 'said what is in the way');
      else if (m.kind === 'look') api.emit('choice', `read part ${id.replace('read-', '')}`);
      else if (m.kind === 'step') api.emit('choice', 'sent the answers');
    },
    result(v) {
      const S = snap || read();
      if (!S || !memo) return null;
      const total = memo.parts.length;
      const seenN = Object.keys(S.seen).length;
      const stopped = memo.parts.findIndex((_, i) => !S.seen['p' + (i + 1)]);
      const first = S.answers[0];
      const answered = !!first;
      const firstRight = !!(first && first.correct);
      const fixed = S.answers.some((x) => x.correct);
      const blockers = S.sent ? S.blockers : [];
      const real = blockers.filter((x) => x !== 'none');
      const secs = secsOf(v.ms);

      if (!S.role && !answered) {
        return {
          sentences: [['You opened the memo and ', b('went no further'), '.'], ['A click report would call that a visit. Your sender would know the memo ', b('did not land'), '.']],
          stats: [{ label: 'Understood', value: 'Not yet' }, { label: 'Parts read', value: String(seenN), unit: ` of ${total}` }, { label: 'In your way', value: '—' }],
          viz: null,
          learn: 'This reader opened it and went no further. Your team would know the memo did not land, instead of assuming it did.',
          next: 'Follow up with this reader directly, and put the one thing they must do at the very top.',
          email: `Memo: opened it, went no further, ${fmtSecs(secs)}.`,
          extra: null,
        };
      }

      // where this reader sits, among 39 invented people
      let state = 'unfinished';
      if (answered) state = !firstRight ? 'misread' : real.includes('disagree') ? 'disagree' : real.some((x) => x !== 'disagree') ? 'blocked' : 'ready';
      const reveal = first && first.reveals ? first.reveals : '';
      const why = state === 'misread' ? thinks(reveal)
        : state === 'disagree' ? BLOCK_WHY.disagree
        : state === 'blocked' ? BLOCK_WHY[real[0]]
        : state === 'ready' ? 'understood first time'
        : stopped >= 0 && seenN < total ? `stopped at part ${stopped + 1}` : 'never reached the question';
      const you = { name: 'You', team: S.role, state, claim: state === 'misread' ? first.claim : '', why, you: true };
      const people = memo.sample.people.map((p) => ({ name: p[0], team: p[1], state: p[2], claim: p[3] || '', why: p[4] || '' })).concat(you);
      const count = (arr) => Object.fromEntries(STATE_ORDER.map((k) => [k, arr.filter((x) => x.state === k).length]));
      const teams = memo.sample.teams.map((t) => { const m = people.filter((x) => x.team === t.id); return { id: t.id, label: t.label, n: m.length, counts: count(m), you: m.some((x) => x.you) }; });
      const counts = count(people);

      // the sentences people read differently, most-missed first
      const byClaim = {};
      people.filter((x) => x.state === 'misread' && x.claim).forEach((x) => { (byClaim[x.claim] ||= []).push(x); });
      const claims = Object.entries(byClaim).map(([id, who]) => {
        const c = memo.claims[id];
        const resend = (memo.roles.flatMap((r) => r.q.options).find((o) => o.claim === id && o.resend) || {}).resend || '';
        return { id, text: c.text, part: c.part, n: who.length, who: who.map((x) => x.name), thought: [...new Set(who.map((x) => x.why))].slice(0, 2), resend, you: who.some((x) => x.you) };
      }).sort((x, y) => y.n - x.n || (y.you ? 1 : 0) - (x.you ? 1 : 0));
      // always show the sentence this reader misread, even when others tripped on it more
      const shown = claims.slice(0, 2);
      const yours = claims.find((c) => c.you);
      if (yours && !shown.includes(yours)) shown[1] = yours;
      const waiting = people.filter((x) => x.state === 'blocked');
      const wait = {};
      waiting.forEach((x) => { const k = /template/.test(x.why) ? 'the template' : /time/.test(x.why) ? 'time' : 'knowing how'; wait[k] = (wait[k] || 0) + 1; });

      // what to say about this reader
      const sentences = [];
      const attempts = S.answers.length;
      if (firstRight) sentences.push(['You understood it ', b('first time'), '.']);
      else if (fixed) sentences.push(['You ', b(reveal), ', then fixed it on ', `attempt ${attempts}.`]);
      else if (answered) sentences.push(['You ', b(reveal), ' and left it there.']);
      else if (seenN >= total) sentences.push(['You read all of it but ', b('didn’t answer'), '.']);
      else sentences.push(['You ', b(`stopped at part ${stopped + 1}`), ` of ${total}.`]);
      const fa = Math.round((S.firstAnswerMs || 0) / 1000);
      if (answered && fa >= 9) sentences.push(['You paused ', b(`${fa} seconds`), ' before answering.']);
      else if (answered && fa > 0) sentences.push(['You answered ', b(`in ${plural(fa, 'second')}`), '.']);
      let top = -1;
      memo.parts.forEach((_, i) => { const d = S.dwell['p' + (i + 1)] || 0; if (d > 2500 && (top < 0 || d > (S.dwell['p' + (top + 1)] || 0))) top = i; });
      if (top >= 0 && sentences.length < 4) sentences.push(['You spent longest on ', b(`“${memo.parts[top].title}”`), '.']);
      if (S.sent && sentences.length < 4) sentences.push(real.length ? ['In your way: ', b(list(real.map((x) => (BLOCK_WHY[x] || x)))), '.'] : ['Nothing is ', b('in your way'), '.']);
      else if (answered && sentences.length < 4) sentences.push(['You ', b('didn’t say'), ' what is in your way.']);

      const ready = counts.ready;
      const lead = claims[0];
      let learn;
      if (state === 'misread') learn = `A tick-box would have said “read”. This shows you ${reveal}, and which sentence caused it: one line to fix, not a memo to resend.`;
      else if (state === 'blocked' || state === 'disagree') learn = 'You understood it, and something else is in the way. Your sender would know the memo is not the problem, and what is.';
      else if (state === 'ready') learn = 'A tick-box would say you opened it. This says you understood it and nothing is in your way: someone to leave alone.';
      else learn = `This reader stopped at part ${stopped + 1}, “${memo.parts[Math.max(0, stopped)].title}”. Your team would know exactly where it lost them.`;

      let next;
      if (state === 'misread' && first.resend) next = `Resend just the sentence you misread, with: “${first.resend}” Everyone who read it differently gets the same line.`;
      else if (lead) next = `Rewrite “${lead.text}” and send only that line to the ${plural(lead.n, 'person')} who read it differently. ${Object.keys(wait).length ? 'Then ship what the others are waiting on.' : ''}`.trim();
      else next = 'Nothing to rewrite. Follow up with the people still waiting.';

      const mine = state === 'ready' ? 'understood first time' : state === 'misread' ? reveal : state === 'unfinished' ? 'did not finish' : why;
      return {
        sentences: sentences.slice(0, 4),
        stats: [
          { label: 'Understood', value: firstRight ? 'First time' : fixed ? `Attempt ${attempts}` : 'Not yet' },
          { label: 'Parts read', value: String(seenN), unit: ` of ${total}` },
          { label: 'In your way', value: !S.sent ? '—' : real.length === 0 ? 'Nothing' : real.length === 1 ? BLOCK_SHORT[real[0]] : `${real.length} things` },
        ],
        viz: {
          kind: 'readiness',
          title: 'If this went to a team of 40',
          caption: `${memo.sample.note} Your row is real. In a real send, the sender picks what they see, by team or by name, and everyone is told before they start.`,
          data: { total: people.length, ready, starts: memo.starts, teams, people, claims: shown, wait, states: STATE_ORDER },
        },
        learn,
        next,
        email: `Memo: ${mine}${S.sent ? (real.length ? `; in the way: ${real.map((x) => BLOCK_WHY[x]).join(', ')}` : '; nothing in the way') : ''}; read ${seenN} of ${total} parts in ${fmtSecs(secs)}.`,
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
