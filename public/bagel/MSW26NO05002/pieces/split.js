/* split: beat 4, the peak. Two clipped copies of one full-height warm pane; the clips never change, only transform and opacity are written.
 * Each pane box is twice the screen wide (local centre = the fold), so the fold can sit off-centre by transform alone.
 * Local progress q runs 0..1 over the peak's span in the beats table.
 *   before q 0      the rig fades in over the last 0.02 of beat 3 (u3 0.86 to 1, ease-out) while the B3 card folds open and lifts away (seam.js), so q 0 is the one-pane DROPBOX hook
 *   q 0    to 0.16  one warm pane; DROPBOX in ink across the fold; the people's line rises; an ink crease draws down the fold
 *   q 0.16 to 0.44  the fold tears on the 0.2 spring; DROP and BOX part, each whole in its own pane; the gap shows the dark ground,
 *                   the backdrop and a perforation strip (depth 0.6)
 *   p 0.533 to 0.55 the sides swap once, as the tear spring settles: the right pane is lit cool slate, BOX turns from ink to light text, the cool rule takes the crease;
 *                   the agents' title takes the text band from p 0.535 (the people's is gone by then), and the two echoes land with the panes they sit in:
 *                   'storage for / agents' and 'files for / people' are at full opacity from p 0.55, each with its 'framing' label
 *   p 0.55 to 0.714 hold the settled split (the labels drift 10 px apart); beat 5 takes the screen after the span
 * The tear is sized by the glyphs: the overshoot peak is exactly the room DROP and BOX leave, so neither is ever cropped.
 * Polish 5d: the rig enters from 0.6 (not 0.4), so the fold never shows a mud frame; the BOX breath is gone; DROP and BOX keep a 24 px outer margin (their inner
 *   padding is what the tear leaves after that, 0 to 12 px; the tear itself is unchanged); the two echoes are a pair, 'files for / people' and 'storage for / agents',
 *   both 32 px, or both 17 px when 'storage for' does not fit the cool pane at 32; 'framing' is 13 px at full colour, weight 500.
 * Polish 5d round 2: titles hand over at the boundary (the outgoing is at 0 on it, the incoming starts from 0 on it), here and at p 0.535; DROP and BOX take a fixed
 *   8 px inner padding from the tear edges (the tear is unchanged, so on a 390 px phone the outer margin is about 20 px settled, not 24); the echo block starts 96 px (5d round 3; was 64)
 *   below the pane's vertical centre and arrives with the swap, so the cool echo never fades up over the warm pane.
 * Reduced motion: panes already apart and lit, final words only, no tear, no spring; fades kept. */
Bagel.register('split', function (root, ctx, B) {
  var U = Bagel.util, M = Bagel.motion, T = TIGRIS, el = U.el, put = T.put, line = T.line;
  var a = B.split[0], b = B.split[1], LEAD = 0.02, TAIL = 0.03;   /* LEAD: the rig fades in over the B3 dog-ear hand-over, u3 0.86 to 1 (p 0.409 to 0.429) */
  var TEAR = T.spring(0.2), PEAK = 1;
  for (var i = 1; i < 400; i++) PEAK = Math.max(PEAK, TEAR(i / 400));

  /* text band: the people's line first, the agents' words after the swap (they overlap briefly, so the band is never empty) */
  var sayA = el('div', { 'class': 'say r' }, T.top);
  var a1 = el('span', { 'class': 't', 'data-gate': 'text', text: 'Dropbox keeps' }, sayA);
  var a2 = el('span', { 'class': 't', 'data-gate': 'text', text: 'files for people.' }, sayA);
  var sayC = el('div', { 'class': 'say r' }, T.top);
  var c1 = el('span', { 'class': 't', 'data-gate': 'text', text: 'DBX Agent Cloud' }, sayC);
  var c2 = el('span', { 'class': 'b', 'data-gate': 'text', text: 'will initially offer object storage as a stand-alone product' }, sayC);
  var c3 = el('span', { 'class': 's', 'data-gate': 'text', text: 'TechCrunch, 5 Nov 2026' }, sayC);

  /* art band, back to front: perforation strip (0.6), left pane, right pane (1.0), the people's words; the backdrop (0.2) is behind all */
  var rig = el('div', { 'class': 'rig' }, T.art);
  var strip = el('div', { 'class': 'strip', 'aria-hidden': 'true' }, rig);
  function buildStrip() {
    strip.innerHTML = '';
    var h = Math.round(T.H * 2), d = '';
    for (var y = 4; y < h; y += 16) d += 'M12 ' + y + 'v8';
    var svg = el('svg', { width: 24, height: h, viewBox: '0 0 24 ' + h }, strip);
    el('path', { d: d, stroke: '#6CB4E6', 'stroke-width': '2', fill: 'none' }, svg);
  }
  buildStrip();

  var left = el('div', { 'class': 'pane left', 'aria-hidden': 'true' }, rig);
  el('div', { 'class': 'fill warm' }, left);
  var wL = el('div', { 'class': 'word', 'data-gate': 'art', 'data-gate-group': 'pane' }, left);
  var drop = el('span', { 'class': 'drop', text: 'DROP' }, wL);

  var right = el('div', { 'class': 'pane right', 'aria-hidden': 'true' }, rig);
  el('div', { 'class': 'fill warm' }, right);
  var wR = el('div', { 'class': 'word', 'data-gate': 'art', 'data-gate-group': 'pane' }, right);
  var box = el('span', { 'class': 'box', text: 'BOX' }, wR);
  var crease = el('div', { 'class': 'crease' }, right);
  var cool = el('div', { 'class': 'fill cool' }, right);
  var wLit = el('div', { 'class': 'word lit', 'data-gate': 'art', 'data-gate-group': 'pane' }, right);
  var litBox = el('span', { 'class': 'box', text: 'BOX' }, wLit);
  var rule = el('div', { 'class': 'rule' }, right);

  var people = el('div', { 'class': 'people' }, rig);
  var p1 = el('span', { 'class': 'p', 'data-gate': 'text', html: 'files for<br>people' }, people);
  var p2 = el('span', { 'class': 'f', 'data-gate': 'text', html: '<i>framing</i>' }, people);
  /* the echo in the cool pane: 'storage for agents' (the chosen telling's name, spec story.detail.tellings A), framed like the people's words.
     The two echoes share one size: 32 px if 'storage for' fits the cool pane, else both 17 px (class sm on both) */
  var agents = el('div', { 'class': 'agents' }, rig);
  var g1 = el('span', { 'class': 'p', 'data-gate': 'text', html: 'storage for<br>agents' }, agents);
  var g2 = el('span', { 'class': 'f', 'data-gate': 'text', html: '<i>framing</i>' }, agents);

  /* geometry, read at mount, on resize and once the fonts land (never per frame):
     dx centres DROPBOX on the screen (the fold sits where DROP ends); room is what each word leaves before an 8 px screen margin */
  var G = T.G = { dx: 0, rest: 0, pad: 12 };   /* shared read-only with the seam piece, so beats 3 and 5 meet the peak's fold and settle exactly */
  function measure() {
    var W = T.W, wd = drop.offsetWidth || W * 0.444, wb = box.offsetWidth || W * 0.346;
    var room = Math.max(0, (W - wd - wb) / 2 - 16 - 8);   /* 16 px inner padding per pane, then an 8 px screen margin */
    G.dx = (wd - wb) / 2;
    G.rest = Math.min(0.12 * W, room / PEAK);   /* overshoot peak = rest x PEAK <= room: DROP and BOX stay whole */
    G.pad = 8;   /* 5d round 2: a fixed 8 px inner padding, so neither P nor B touches a tear edge or the cool rule (the outer margin takes the difference) */
    var av = Math.max(60, W - (W / 2 + G.dx + G.rest) - 16 - 24 - 10);   /* the cool pane's visible width, less 16 inside, the 24 px margin and the 10 px drift */
    agents.style.width = (av + 16).toFixed(0) + 'px'; agents.classList.remove('sm'); people.classList.remove('sm');
    if (g1.offsetWidth > av) { agents.classList.add('sm'); people.classList.add('sm'); }
  }
  measure();
  var lastP = null;
  T.onResize(function () { buildStrip(); measure(); strip.__t = null; if (lastP != null) render(lastP); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { measure(); if (lastP != null) render(lastP); });

  var R = M.remap, E = M.ease.out, prevQ = null;
  var X0 = a + 0.1064;                       /* the title hand-over: the people's title is gone by p 0.535, the agents' starts from 0 there */
  var SW0 = a + 0.1040, SW1 = a + 0.1214;    /* the swap, p 0.533 to 0.55: the echoes are at full opacity from SW1 */
  var XO = 0.006;                            /* an outgoing title leaves over the 0.006 before its boundary */
  /* a title line: rises dy px and fades in (ease-out); the exit is quicker, opacity and 8 px up */
  function ttl(n, tin, tout, dy) { put(n, E(tin) * (1 - E(tout)), 'translate3d(0,' + ((1 - E(tin)) * dy - 8 * E(tout)).toFixed(2) + 'px,0)'); }
  function render(p) {
    lastP = p;
    var calm = ctx.reducedMotion(), q = R(p, a, b), on = p >= a - LEAD && p <= b + TAIL;   /* the rig fades out after b; its title lines are gone by b */
    put(rig, on ? (p < a ? 0.6 + 0.4 * E(R(p, a - LEAD, a)) : 1 - E(R(p, b, b + TAIL))) : 0);   /* from 0.6: the first frame is already mostly warm, never a brown dim over the ground */

    /* haptic edge: one snap as the fold tears (the tear is its visual twin) */
    if (prevQ !== null && on && prevQ < 0.16 && q >= 0.16) T.hap('snap');
    prevQ = on ? q : null;

    if (!on) {
      [a1, a2, c1, c2, c3, p1, p2, g1, g2].forEach(function (n) { put(n, 0); });
      return;
    }

    var f;
    if (calm) {
      f = G.rest;
      var o = M.cue(p, a, b, 0.06, 0.08);   /* inside the span only, so it never sits over beat 5's title */
      put(a1, 0); put(a2, 0);
      [c1, c2, c3, p1, p2, g1, g2].forEach(function (n) { put(n, o, 'translate3d(0,0px,0)'); });
      put(crease, 0.6, 'scaleY(1)'); put(cool, 1); put(wLit, 1); put(rule, 1);
      put(strip, 0.7, 'translate3d(' + G.dx.toFixed(2) + 'px,0px,0)');
    } else {
      f = q < 0.16 ? 0 : G.rest * TEAR(R(q, 0.16, 0.44));

      /* words by importance. The people's title starts from 0 on the boundary (B3's is gone by then) and holds; it leaves over [X0 - 0.006, X0] (opacity, 8 px up)
         and the agents' title rises 12 px from 0 at X0 over 0.02; the sub-lines follow 0.015 apart; all leave over [b - 0.006, b], so beat 5 starts on a clear band. */
      var outA = R(p, X0 - XO, X0), gone = R(p, b - XO, b);
      ttl(a1, R(p, a, a + 0.0144), outA, 12);
      ttl(a2, R(p, a + 0.004, a + 0.0184), outA, 12);
      ttl(c1, R(p, X0, X0 + 0.02), gone, 12);
      ttl(c2, R(p, X0 + 0.015, X0 + 0.035), gone, 12);
      ttl(c3, R(p, X0 + 0.030, X0 + 0.050), gone, 8);
      /* the echoes land with the panes they sit in (together with the swap, not after it): full opacity from SW1 (p 0.55), no late fade.
         The cool echo starts 0.004 after the cool fill, so its light words never fade up over the warm pane. */
      line(p1, R(p, SW0, SW1), 0, false);
      line(g1, R(p, SW0 + 0.004, SW1), 0, false);
      line(p2, R(p, SW0 + 0.006, SW1 + 0.003), 0, false, 8);
      line(g2, R(p, SW0 + 0.006, SW1 + 0.003), 0, false, 8);

      /* the ink crease keeps its draw (scaleY) and fades in over p 0.462 to 0.476, so no hairline cuts the word before the tear */
      put(crease, 0.6 * E(R(p, a + 0.0334, a + 0.0474)), 'scaleY(' + E(R(q, 0.04, 0.16)).toFixed(4) + ')');
      put(cool, E(R(p, SW0, SW1 - 0.002)));
      put(wLit, E(R(p, SW0 + 0.002, SW1)));
      put(rule, E(R(p, SW0 + 0.006, SW1 + 0.004)));   /* the accent lands last */
      put(strip, G.rest ? 0.7 * M.clamp01(f / G.rest) : 0,
        'translate3d(' + G.dx.toFixed(2) + 'px,' + M.parallax(p, 0.6, T.H * 0.4, a).toFixed(2) + 'px,0)');
    }
    /* DROP and BOX take their 8 px inner padding (G.pad) as the tear opens (0 at the hook, so the word is whole) */
    var pad = G.pad * (G.rest ? M.clamp01(f / G.rest) : 1);
    put(drop, null, 'translate3d(' + (-pad).toFixed(2) + 'px,0,0)'); put(box, null, 'translate3d(' + pad.toFixed(2) + 'px,0,0)'); put(litBox, null, 'translate3d(' + pad.toFixed(2) + 'px,0,0)');
    put(left, null, 'translate3d(' + (G.dx - f).toFixed(2) + 'px,0,0)');
    put(right, null, 'translate3d(' + (G.dx + f).toFixed(2) + 'px,0,0)');   /* 5d: no breath; the held split is still, the backdrop carries the movement */
    /* the people's block is centred in the warm pane's visible width (0 to the fold) */
    var dr = calm ? 0 : 10 * E(R(p, SW1, b));   /* the two labels drift 10 px in opposite directions over the hold, p 0.55 to the span's end */
    put(people, null, 'translate3d(' + ((G.dx - f) / 2 - dr).toFixed(2) + 'px,0,0)');
    /* the agents' echo starts at the cool pane's edge and moves with it */
    put(agents, null, 'translate3d(' + (G.dx + f + dr).toFixed(2) + 'px,0,0)');
  }
  var unsub = ctx.timeline.subscribe(render);
  return { destroy: function () { unsub(); } };
});
