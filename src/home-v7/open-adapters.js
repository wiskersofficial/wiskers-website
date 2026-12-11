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
  fetch('/practice/team-memo/data/handover.json').then((r) => r.json()).then((j) => { memo = j; }).catch(() => {});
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

// The invented team of 12. The base runs come from the same fixed-seed generator as practice/espresso/results.html
// ("a trainer's view"), so the numbers here match that page. Names and coach questions use their own generator and
// never change the base runs.
const FIX = {
  'steam-air': 'Add a “jug under the wand” prompt before the steam step.',
  'cold-milk': 'Show the milk temperature before the pour, so people know when it is ready.',
  'no-pf': 'Hold the brew button until the portafilter is locked in.',
  'no-cup': 'Add a cup check before the brew button.',
  'other-group': 'Light up the right group so the wrong button is obvious.',
};
const MISTAKE_NOUN = { 'no-pf': 'Brewed with no portafilter', 'no-cup': 'Brewed with no cup', 'other-group': 'Pressed the right-group button', 'steam-air': 'Steamed with no jug', 'cold-milk': 'Poured cold milk' };
const TEAM_NAMES = ['Amira K.', 'Jonas P.', 'Lucy T.', 'Diego R.', 'Hana S.', 'Owen B.', 'Fatima Z.', 'Callum D.', 'Nia O.', 'Mateo G.', 'Elise V.', 'Raj N.'];
function exampleTeam() {
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const where = { 'no-pf': 'brew', 'no-cup': 'brew', 'other-group': 'brew', 'steam-air': 'steam', 'cold-milk': 'pour' };
  const out = [];
  for (let i = 0; i < 12; i++) {
    const stepMs = { dock: 2500 + r() * 6000, cup: 1500 + r() * 3000, brew: 3500 + r() * 4000, steam: 6500 + r() * 9000, pour: 8000 + r() * 5000 };
    const mistakes = []; const misses = [];
    for (const k of Object.keys(where)) if (r() < (k === 'steam-air' ? 0.42 : k === 'other-group' ? 0.25 : 0.12)) mistakes.push({ why: k, step: where[k] });
    for (const st of ['dock', 'dock', 'steam', 'steam', 'steam']) if (r() < 0.3) misses.push({ step: st });
    const asks = r() < 0.4 ? 1 + Math.floor(r() * 2) : 0;
    const score = Math.max(0, 100 - mistakes.length * 10 - asks * 5);
    out.push({ name: TEAM_NAMES[i], stepMs, mistakes, misses, asks, score });
  }
  // what each person asked the coach, and where (invented, steam-heavy because that is where people stall)
  let q = 11; const rr = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  out.forEach((p) => { p.questions = Array.from({ length: p.asks }, () => ({ step: rr() < 0.55 ? 'steam' : rr() < 0.5 ? 'brew' : 'dock', label: rr() < 0.4 ? 'What’s next?' : rr() < 0.58 ? 'Why does this matter?' : 'I’m stuck' })); });
  return out;
}
const medianOf = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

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
      let hard = (keys.length ? keys : ORDER.filter((k) => slipsBy(k) || asksBy(k))).reduce((a, k) => {
        if (!a) return k;
        const sa = slipsBy(a) * 1000 + asksBy(a) * 100 + (done[a] || 0) / 100;
        const sk = slipsBy(k) * 1000 + asksBy(k) * 100 + (done[k] || 0) / 100;
        return sk > sa ? k : a;
      }, '');
      // No slip and no question at that step? Then only call it a struggle if it took clearly longer than the team's median.
      if (hard && !slipsBy(hard) && !asksBy(hard)) {
        const ex = exampleTeam();
        const slow = keys.map((k) => [k, done[k] / medianOf(ex.map((p) => p.stepMs[k]))]).sort((x, y) => y[1] - x[1])[0];
        hard = slow && slow[1] > 1.3 ? slow[0] : '';
      }
      const trouble = !!hard && (slipsBy(hard) > 0 || asksBy(hard) > 0);
      const stuck = asks.filter((x) => x.label === ASK.stuck).length;
      const sentences = [];
      if (all) sentences.push(['You made the ', b('whole latte'), ` in ${fmtSecs(secs)}: `, b(ready ? 'ready for a shift' : 'not ready for a shift yet'), '.']);
      else if (keys.length) sentences.push(['You finished ', b(`${keys.length} of 5`), ' steps.']);
      else sentences.push(['You didn’t finish a step in ', b(fmtSecs(secs)), '.']);
      if (hard && trouble) sentences.push(['You struggled most with ', b(`“${STEP[hard]}”`), done[hard] ? `: ${(done[hard] / 1000).toFixed(1)} s${slipsBy(hard) ? ` and ${plural(slipsBy(hard), 'slip')}` : ''}.` : '.']);
      else if (hard) sentences.push(['Your slowest step was ', b(`“${STEP[hard]}”`), `: ${(done[hard] / 1000).toFixed(1)} s, against a team median of ${(medianOf(exampleTeam().map((p) => p.stepMs[hard])) / 1000).toFixed(1)} s.`]);
      if (asks.length) { const at = asks[0].step; sentences.push(['You asked for help ', b(plural(asks.length, 'time')), `, first at “${STEP[at]}”${stuck ? `, and said “I’m stuck”` : ''}.`]); }
      else if (keys.length) sentences.push(['You didn’t ask for help ', b('once'), '.']);
      if (firstMove > 5000) sentences.push(['You looked around for ', b(`${secsOf(firstMove)} seconds`), ' before your first move.']);

      const hardName = hard ? STEP[hard] : '';
      const newRun = savedRuns() > baseline;

      // the invented team, and where this run sits beside it
      const team = exampleTeam();
      const stateOf = (sc) => (sc >= 90 ? 'ready' : sc >= 75 ? 'nearly' : 'coaching');
      const stepsData = ORDER.map((k) => {
        const hit = (p) => p.mistakes.some((m) => m.step === k) || p.misses.some((m) => m.step === k);
        const slips = {};
        team.forEach((p) => p.mistakes.filter((m) => m.step === k).forEach((m) => { slips[m.why] = (slips[m.why] || 0) + 1; }));
        const top = Object.entries(slips).sort((x, y) => y[1] - x[1])[0];
        const asked = {};
        team.forEach((p) => p.questions.filter((x) => x.step === k).forEach((x) => { asked[x.label] = (asked[x.label] || 0) + 1; }));
        const topAsk = Object.entries(asked).sort((x, y) => y[1] - x[1])[0];
        const med = medianOf(team.map((p) => p.stepMs[k]));
        return {
          id: k, name: STEP[k], short: SHORT[k], med, hes: team.filter(hit).length,
          slip: top ? { why: top[0], label: MISTAKE_NOUN[top[0]], n: top[1] } : null,
          ask: topAsk ? { label: topAsk[0], n: topAsk[1] } : null,
          asks: Object.values(asked).reduce((q, v) => q + v, 0),
          you: k in done ? { ms: done[k], slips: slipsBy(k), asks: asksBy(k) } : null,
        };
      });
      const worst = [...stepsData].sort((x, y) => y.hes - x.hes)[0];
      const people = team.map((p) => {
        const trouble = ORDER.map((k) => [k, p.mistakes.filter((m) => m.step === k).length * 2 + p.misses.filter((m) => m.step === k).length]).sort((x, y) => y[1] - x[1])[0];
        const st = stateOf(p.score);
        const slipText = [...new Set(p.mistakes.map((m) => MISTAKE_NOUN[m.why].toLowerCase()))].join(', ');
        return { name: p.name, score: p.score, state: st, step: trouble[1] ? trouble[0] : '', why: slipText || (st === 'ready' ? 'clean run' : 'slow and hesitant'), action: st === 'ready' ? 'Put on the rota' : `30 seconds on ${trouble[1] ? SHORT[trouble[0]].toLowerCase() : 'the whole drink'}` };
      });
      const teamReady = people.filter((p) => p.state === 'ready').length;
      const youState = score === null ? 'unfinished' : stateOf(score);
      const you = { name: 'You', score, state: youState, step: hard || '', why: slips.length ? [...new Set(slips.map((x) => x.why))].join(', ') : score === null ? 'did not finish' : 'clean run', action: youState === 'ready' ? 'Put on the rota' : score === null ? 'Finish the drink' : hard ? `30 seconds on ${SHORT[hard].toLowerCase()}` : '30 seconds on the whole drink', you: true };
      const allAsks = team.flatMap((p) => p.questions);
      const askCount = {};
      allAsks.forEach((x) => { askCount[x.label] = (askCount[x.label] || 0) + 1; });
      const askTop = Object.entries(askCount).sort((x, y) => y[1] - x[1])[0];
      const askAtWorst = worst.ask;
      const fix = worst.slip ? FIX[worst.slip.why] : 'Add a prompt before this step.';

      const notReady = 12 - teamReady;
      const learn = `A completion report would say all 12 finished. It would not tell you that only ${teamReady} can make the drink, or that ${worst.hes} of 12 stumble on “${worst.name}”, which is a fault in the training.`;
      let next;
      if (youState === 'ready') next = `Put this person on the rota. Give the ${notReady} who are not ready 30 seconds on “${worst.name}”, then check them again before their next shift.`;
      else if (score === null) next = 'Let them finish the drink, then read where they slowed down. The 6 who are not ready on the team need 30 seconds on “' + worst.name + '”.';
      else next = `Give this person 30 more seconds on “${hardName || 'the whole drink'}”, along with the ${notReady} others who are not ready. Then check again before the next shift.`;

      return {
        sentences: sentences.slice(0, 4),
        stats: [
          { label: 'Ready for a shift', value: score === null ? 'Not finished' : ready ? 'Yes' : 'Not yet' },
          { label: trouble || !hard ? 'Struggled on' : 'Slowest step', value: hard ? SHORT[hard] : all ? 'Nothing' : '—' },
          { label: 'Score', value: score !== null ? String(score) : '—', unit: score !== null ? ' / 100' : '' },
        ],
        viz: {
          kind: 'training',
          title: 'If this were your team of 12',
          caption: `An invented team of 12, the same one as in the trainer’s view. Your run is set beside it. Coach questions are invented too. In a real team, this is what the trainer sees without reading a single run.`,
          data: { n: 12, ready: teamReady, steps: stepsData, worst: worst.id, people: [you, ...people.sort((x, y) => ['coaching', 'nearly', 'ready'].indexOf(x.state) - ['coaching', 'nearly', 'ready'].indexOf(y.state))], youState, ask: askTop ? { label: askTop[0], n: askTop[1], total: allAsks.length, atWorst: askAtWorst } : null, fix, slipTop: worst.slip },
        },
        learn,
        next,
        email: `Training: ${keys.length} of 5 steps in ${fmtSecs(secs)}${score !== null ? `, score ${score}/100` : ''}${hardName ? `, struggled on “${hardName}”` : ''}, asked for help ${plural(asks.length, 'time')}.`,
        extra: { label: newRun ? 'Find your run in the full trainer’s view' : 'Open the full trainer’s view', src: '/practice/espresso/results.html?example&embed=1', shape: 'wide', name: 'the trainer’s view' },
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
