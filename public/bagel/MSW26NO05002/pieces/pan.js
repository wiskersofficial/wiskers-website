/* pan: the depth layer. Two rows of file-card outline hairlines (cool, none behind the title band or in the bottom 120 px), panned across the whole slice on translateX only:
 * the near row at depth 0.2 (three scales, opacity 0.30), a slower, larger row behind it at depth 0.1 (opacity 0.14). The drift is one continuous move over the whole slice (a pure function of p).
 * It moves on every screen and shows through the gap at the peak. Reduced motion holds it still.
 * 5d round 3: strokes at 0.50, the row held at 0.6 outside the peak (0.30 seen) and 1 in the peak (0.50 seen).
 * 5d round 2: the near row's strokes are drawn at 0.40 and the row sits at opacity 0.75 (0.30 seen) everywhere except the peak: over p a to a + 0.02 it rises to 1 (0.40 seen)
 *   and falls back over b to b + 0.01. In the peak the panes cover the art band and the title band has no outlines, so the 0.40 shows only in the gap.
 * 5d: the near row at 0.30 (cool blue), so it reads in the ground beside the slab (B1, B2, B6), around the card (B3) and in the peak's gap; translateX only.
 * 5c: outline opacity raised from 0.16 to 0.22 (the Critic found it barely visible; the spec's 12 to 16 percent is superseded), range 5 to 8 screen widths, the second row added. */
Bagel.register('pan', function (root, ctx, B) {
  var U = Bagel.util, M = Bagel.motion, T = TIGRIS, rows = [];
  var R = M.remap, E = M.ease.out, a = B.split[0], b = B.split[1];
  var RANGE = 8;                                   /* parallax range in screen widths: depth 0.2 x 8 W = 1.6 screen widths over the slice */
  /* one row: svg of dog-eared file outlines; cell = grid step, sizes = scale pick, op = stroke opacity, depth = parallax depth */
  function row(seed, cell, sizes, op, depth) {
    var W = T.W, H = T.H, band = (T.top && T.top.clientHeight) || 224, w = Math.round(W * (1 + depth * RANGE) + 48), r = U.rng(seed), d = '';
    var svg = U.el('svg', { width: w, height: H, viewBox: '0 0 ' + w + ' ' + H }, T.pan);
    for (var rw = 0, y = -cell / 2; y < H + cell; y += cell, rw++) {
      for (var x = (rw % 2) * cell / 2; x < w + cell; x += cell) {
        if (r() < 0.3) continue;                    /* gaps, so it never reads as a grid */
        var q = r(), s = q < 0.45 ? sizes[0] : q < 0.8 ? sizes[1] : sizes[2], cw = 36 * s, ch = 48 * s, f = 10 * s;
        var cx = x + (r() - 0.5) * cell * 0.5, cy = y + (r() - 0.5) * cell * 0.5;
        if (cy < band + 8) continue;                  /* the title band stays clean */
        if (cy + ch > H - 120) continue;              /* nor the bottom, where a lone outline reads as a stray chip */
        d += 'M' + cx.toFixed(1) + ' ' + cy.toFixed(1) + 'h' + (cw - f).toFixed(1) + 'l' + f.toFixed(1) + ' ' + f.toFixed(1) + 'v' + (ch - f).toFixed(1) + 'h' + (-cw).toFixed(1) + 'z' +
             'M' + (cx + cw - f).toFixed(1) + ' ' + cy.toFixed(1) + 'v' + f.toFixed(1) + 'h' + f.toFixed(1);
      }
    }
    U.el('path', { d: d, fill: 'none', stroke: '#6CB4E6', 'stroke-width': '1', 'stroke-opacity': String(op), 'stroke-linejoin': 'round' }, svg);
    return { svg: svg, depth: depth, last: NaN, gap: false };
  }
  var lastP = 0;
  function build() {
    T.pan.innerHTML = '';
    rows = [row(5003, 168, [1.4, 1.9, 2.4], 0.14, 0.1), row(5002, 112, [0.6, 1, 1.5], 0.50, 0.2)];   /* the slower row first, so it sits behind */
    rows[1].gap = true;                             /* the near row: 0.50 strokes, held at 0.6 (0.30 seen) outside the peak's gap */
    draw(lastP);
  }
  function draw(p) {
    var lift = E(R(p, a, a + 0.02)) * (1 - E(R(p, b, b + 0.01)));   /* 0 outside the peak, 1 while the gap is open */
    rows.forEach(function (rw) {
      if (rw.gap) T.put(rw.svg, 0.6 + 0.4 * lift);
      var x = ctx.reducedMotion() ? 0 : M.parallax(p, rw.depth, T.W * RANGE);
      if (Math.abs(x - rw.last) < 0.05) return;
      rw.last = x;
      rw.svg.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
    });
  }
  build();
  T.onResize(build);
  var unsub = ctx.timeline.subscribe(function (p) { lastP = p; draw(p); });
  return { destroy: function () { unsub(); } };
});
