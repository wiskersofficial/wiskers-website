/* say: the words of beats 1, 2, 3, 5 and 6 (the peak, beat 4, carries its own words in split.js).
 * Top-stack kinetic lines on the dark ground: each beat's title is its own lines, rising in turn by importance (title, then the rest), about 0.07 of a beat apart,
 * on the 0.2 spring; exits are a plain quicker fade. Titles are the spec's, joined; the 32 px line carries the lead and the 17 px line the rest.
 * Alignment varies by beat (B1 left, B2 right, B3 left, [B4 right], B5 left, B6 centred).
 * Light text (the rolled title treatment) is the light words on the dark ground and nothing more: 5d removed the swept warm bars on B1 and B6 (decoration).
 * Lines (5d round 2): no two titles ever share the band. The outgoing title leaves over [end - 0.006, end] (opacity and 8 px up) and is at 0 on the boundary;
 * the incoming starts from 0 on the boundary and rises 12 px (first line on the spring, the rest 10 px, ease-out). The boundary is the crossfade's midpoint.
 * The first beat greets (visible at p 0); the last beat holds. The peak (split.js) uses the same hand-over at its own edges. */
Bagel.register('say', function (root, ctx, B) {
  var U = Bagel.util, M = Bagel.motion, T = TIGRIS, el = U.el, put = T.put, line = T.line, R = M.remap, E = M.ease.out;
  var BEATS = [
    { k: 'deal', al: 'l', base: 0.04, lines: [
      ['t', 'Dropbox is buying Tigris for about $350M,'],
      ['b', 'apparently its largest acquisition'],
      ['s', 'Dropbox 8-K, 3 Nov 2026; TechCrunch, 5 Nov 2026']] },
    { k: 'who', al: 'r', base: 0.02, lines: [
      ['t', 'Tigris, founded by former Uber engineers']] },
    { k: 'what', al: 'l', base: 0.02, lines: [
      ['t', 'Its product: S3-compatible object storage,'],
      ['b', 'globally distributed']] },
    { k: 'next', al: 'l', base: 0.10, lines: [
      ['t', 'Planned: more content types,'],
      ['b', 'and filesystem features for AI agents'],
      ['s', 'TechCrunch, 5 Nov 2026']] },
    { k: 'close', al: 'c', base: 0.02, lines: [
      ['t', 'Not closed yet: expected Q4 2026,'],
      ['b', '\'may not close within the expected timeframe or at all\'.'],
      ['s', 'Dropbox 8-K, 3 Nov 2026']] }
  ];
  var RISE6 = T.spring(0.25);                       /* first line: 12 px rise on the spring (a 3 px overshoot); the rest ease out over 10 px */
  var XO = 0.006, WIN = 0.16;   /* the outgoing leaves over [end - XO, end]; the incoming starts on the boundary and takes WIN of its beat */
  function ln(n, tin, tout, j) {
    var o = E(tin) * (1 - E(tout)), y = (j === 0 ? (1 - RISE6(tin)) * 12 : (1 - E(tin)) * 10) - 8 * E(tout);
    put(n, o, 'translate3d(0,' + y.toFixed(2) + 'px,0)');
  }

  var items = BEATS.map(function (d, i) {
    var box = el('div', { 'class': 'say ' + d.al }, T.top);
    return {
      span: B[d.k], base: d.base, first: i === 0, last: d.k === T.order[T.order.length - 1],
      n: d.lines.map(function (l) { return el('span', { 'class': l[0], 'data-gate': 'text', text: l[1] }, box); })
    };
  });
  var unsub = ctx.timeline.subscribe(function (p) {
    var calm = ctx.reducedMotion();
    items.forEach(function (it) {
      var len = it.span[1] - it.span[0], ur = (p - it.span[0]) / len;
      var inside = p >= it.span[0] && p <= it.span[1];
      if (!inside) { it.n.forEach(function (n) { put(n, 0); }); return; }
      var out = it.last ? 0 : R(p, it.span[1] - XO, it.span[1]);
      it.n.forEach(function (n, j) {
        if (calm) { put(n, M.cue(p, it.span[0], it.span[1], it.first ? 0 : 0.1, 0.1, it.first), 'translate3d(0,0px,0)'); return; }
        var s0 = it.first ? it.base + 0.06 * j : 0.06 * j;   /* by importance: the lead first, 0.06 of a beat apart, from the boundary */
        ln(n, it.first ? 1 : R(ur, s0, s0 + WIN), out, j);
      });
    });
  });
  return { destroy: function () { unsub(); } };
});
