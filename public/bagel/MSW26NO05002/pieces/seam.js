/* seam: the art of beats 1, 2, 3, 5 and 6, around the peak (beat 4, split.js). One warm sheet and one hairline carry the whole slice.
 *   B1  the slab: one warm sheet, its right edge a flat hairline (the seam); "$350M" in ink at the height DROPBOX will take
 *   B2  the peel: the slab's top-right corner lifts about the fold and lies back flat, darker underside up, the founders' line printed on it
 *   B3  the corner lies flat again and the sheet shrinks into one file card on the seam (Tigris's own wording); then it grows into the left half
 *       of the peak's pane, the hairline already at the peak's fold
 *       5c hand-over (u3 0.766 to 1, p 0.395 to 0.429): the dog-ear folds open from its tip (the cool diagonal turns upright from -45 degrees and slides to the peak's fold), the card lifts 12 px and
 *       scales 1.00 to 1.12 about its top-right corner and fades out over u3 0.84 to 0.93, while the peak's slab fades in over u3 0.8 to 1 (exit 0.02 quicker than entry); ease-out.
 *   --  the peak: the rig (split.js) sits on top; this layer is hidden (its panes would show in the gap)
 *   B5  the warm pane shrinks to 30 percent (scaleX) and the cool pane opens; four chips labelled "planned" rise in it on a stagger
 *   B6  the warm sheet returns fast to the slab's edge (ease out, done by u 0.1), the cool pane fades, the hairline is the slab's again;
 *       then 'Not closed.', the date and the headcount line rise in reading order (5d: no stamp ring, no tilt)
 * Polish 5a: B1 slab with a folded top edge and $350M pinned low; B2 peel with a cool fold edge, a flat shadow band and a cast shadow; B3 file card with a dog-ear that folds open
 *   into the peak's crease (a cool diagonal turns upright and joins the fold); B5 cool pane with a dog-ear cut and outlined file chips; B6 rubber-stamp block.
 * Polish 5d (elegance): the slab's top fold bars, the B1 crease, the flap's cast shadow and apex facet, and the stamp's ring and tilt are gone. The seam is a 2 px dashed
 *   perforation 8 px off the slab's edge, the same dash as the peak's gap strip, from p 0; it shows wherever ground meets the slab (B1 to B3, B6) and gives way to the cool rule in B5.
 *   "$350M" sits at the slab's vertical centre; in B6 "Expected Q4 2026" does, with "Not closed." above it as plain words (fade and rise, no stamp).
 * Everything is a pure function of p. Only transform and opacity are written per frame (visibility is a switch); sizes and positions are set
 * once, as custom properties, at mount, on resize and when the fonts land. The warm sheet is a plain colour, so scaling it never distorts words
 * (words sit in their own layers). The peel is a 3D fold: the flap rotates about the fold line (perspective on the corner box, two faces, backface hidden).
 * Polish 5d round 2: the peel's shade band is removed (the darker underside and the cool fold line carry the fold); the B5 and B6 corner dog-ear is removed.
 * Reduced motion: no fold, no spring, no slide. Each beat shows its own reading state (the peel already open, the card, the chips, the stamp)
 * and the layer cross-fades between beats. */
Bagel.register('seam', function (root, ctx, B) {
  var U = Bagel.util, M = Bagel.motion, T = TIGRIS, el = U.el, put = T.put, line = T.line, R = M.remap, E = M.ease.out, IO = M.ease.inout, RISE = T.spring(0.2);
  var a = B.split[0], b = B.split[1], bd = B.deal, bw = B.who, bt = B.what, bn = B.next, bc = B.close;
  function L(x, y, t) { return x + (y - x) * t; }
  function px(n) { return Math.round(n) + 'px'; }

  var sl = el('div', { 'class': 'sl' }, T.art);
  var hl = el('div', { 'class': 'hl', 'aria-hidden': 'true' }, sl);

  /* the sheet (its top edge a page fold: a darker strip and a flat shadow below it), and the peel in its top-right corner */
  var obj = el('div', { 'class': 'obj', 'aria-hidden': 'true' }, sl);
  el('div', { 'class': 'sheet' }, obj);
  var peel = el('div', { 'class': 'peel' }, obj);
  var hole = el('div', { 'class': 'hole' }, peel);
  var flap = el('div', { 'class': 'flap' }, peel);
  el('div', { 'class': 'face front' }, flap);
  var back = el('div', { 'class': 'face back' }, flap);
  var under = el('div', { 'class': 'under', 'data-gate': 'text', html: '<span class="u1">$25M Series A led by</span><span class="u2">Spark Capital,</span><span class="u1">with a16z, Oct 2025</span>' }, back);
  var UL = [].slice.call(under.children);
  var fold = el('div', { 'class': 'fold' }, peel);                /* the cool hairline along the diagonal */

  /* the card's dog-ear: a small peel on the card's top-right; the B2 flap lands on it; it opens into the peak's crease */
  var dog = el('div', { 'class': 'dog', 'aria-hidden': 'true' }, sl);
  var dhole = el('div', { 'class': 'hole' }, dog);
  var dflap = el('div', { 'class': 'flap' }, dog);
  el('div', { 'class': 'face front' }, dflap);
  el('div', { 'class': 'face back' }, dflap);
  var dgl = el('div', { 'class': 'dgl', 'aria-hidden': 'true' }, sl);

  /* words that sit on the sheet (own layers, not scaled) */
  var big = el('div', { 'class': 'big' }, sl);
  var bigNote = el('span', { 'class': 'ab', 'data-gate': 'text', text: 'about' }, big);
  var bigNum = el('span', { 'class': 'num', 'data-gate': 'text', text: '$350M' }, big);
  var ctext = el('div', { 'class': 'ctext' }, sl);
  var c1 = el('span', { 'class': 'ct', 'data-gate': 'text', text: 'S3-compatible' }, ctext);
  var c2 = el('span', { 'class': 'cb', 'data-gate': 'text', text: 'globally distributed object storage' }, ctext);
  var c3 = el('span', { 'class': 'cs', 'data-gate': 'text', html: '<i>Tigris\'s own words, tigrisdata.com/about</i>' }, ctext);

  /* beat 5 and 6: the cool pane, its rule and the chips (5d round 2: the pane's corner dog-ear is gone; the card's dog-ear on B3 is the only fold corner) */
  var cp = el('div', { 'class': 'cp', 'aria-hidden': 'true' }, sl);
  var rl = el('div', { 'class': 'rl', 'aria-hidden': 'true' }, sl);
  var chips = el('div', { 'class': 'chips' }, sl);
  var CH = [0, 1, 2, 3].map(function () {
    var c = el('div', { 'class': 'chip', 'aria-hidden': 'true' }, chips);
    el('span', { 'data-gate': 'text', text: 'planned' }, c);
    return c;
  });
  /* an outlined file shape (dog-ear top right) behind each chip's label; rebuilt whenever the chip width changes */
  function chipShape(c, w) {
    if (c.__svg) c.removeChild(c.__svg);
    var e = 16, svg = el('svg', { width: w, height: 64, viewBox: '0 0 ' + w + ' 64', 'aria-hidden': 'true' });
    el('path', { d: 'M1 1H' + (w - e - 1) + 'L' + (w - 1) + ' ' + (e + 1) + 'V63H1Z', fill: '#14172A', stroke: '#6CB4E6', 'stroke-width': '2', 'stroke-linejoin': 'round' }, svg);
    el('path', { d: 'M' + (w - e - 1) + ' 1V' + (e + 1) + 'H' + (w - 1), fill: 'none', stroke: '#6CB4E6', 'stroke-width': '2', 'stroke-linejoin': 'round' }, svg);
    c.insertBefore(svg, c.firstChild); c.__svg = svg;
  }
  /* beat 6: 'Not closed.', the date, and the headcount line, in one column on the slab; 'Expected Q4 2026' at the slab's vertical centre */
  var sg = el('div', { 'class': 'sg' }, sl);
  var sb = el('div', { 'class': 'sb' }, sg);
  var sn = el('span', { 'class': 'sn', 'data-gate': 'text', html: 'Not<br>closed.' }, sb);
  var sq = el('span', { 'class': 'sq', 'data-gate': 'text', text: 'Expected Q4 2026' }, sg);
  var sa = el('span', { 'class': 'sa', 'data-gate': 'text', html: '<i>As of 9 Nov 2026</i>' }, sg);
  var hc = el('div', { 'class': 'hc', 'data-gate': 'text', html: '<i>Dropbox says it currently has no plans to reduce headcount as part of the acquisition. TechCrunch, 5 Nov 2026.</i>' }, sg);

  /* geometry: read at mount, on resize and when the peak's glyph measure changes (never per frame) */
  var g = {}, sig = '';
  function geo() {
    var G = T.G || { dx: 0, rest: 0 };
    g.W = T.W; g.Ha = T.art.clientHeight || (T.H - 224);
    g.Xs = g.W - 48;                                          /* the slab's right edge, the seam of beat 1 and beat 6 */
    g.f = G.rest; g.Xf = g.W / 2 + G.dx;                     /* the peak's fold and settle */
    g.SL = Math.round(g.W * 0.3);                             /* the warm pane at the end of beat 5: the cool pane takes about 70 percent */
    g.D = Math.round(Math.min(g.Xs, g.Ha * 0.55, 340));        /* the peel's leg: the underside is widest at its foot */
    g.ch = Math.round(Math.min(300, g.Ha * 0.48));            /* the card: the slab's width, cut down to a file's height */
    g.ct = Math.round((g.Ha - g.ch) * 0.36);
    g.xcEnd = g.SL;                                           /* where the cool pane's edge rests at the end of beat 5 (the gap has closed) */
    g.chw = Math.round(Math.max(112, Math.min(168, g.W - g.xcEnd - 32)));
    var stepX = Math.min(12, Math.max(0, (g.W - 16 - g.chw - (g.xcEnd + 16)) / 3)), stepY = Math.min(112, (g.Ha - 200) / 3);
    g.cx = [0, 1, 2, 3].map(function (i) { return g.xcEnd + 16 + i * stepX; });
    var top0 = Math.max(48, Math.min(80, Math.round((g.Ha - (3 * stepY + 64)) / 8) * 4));   /* about the same space above and below the stack, 48 to 80 px */
    g.cy = [0, 1, 2, 3].map(function (i) { return top0 + 16 + i * stepY; });
    g.chMax = Math.max(0, g.W - 16 - (g.cx[3] + g.chw));     /* the most the chips may slide right with the pane: their right edge stays 16 px inside it */
    g.sx = (g.xcEnd + g.W) / 2; g.sy = g.Ha * 0.42;           /* where the card sits, and where the chips begin */
    return g;
  }
  /* the perforation: 2 px dashes, 8 on and 8 off, the art band's height (the peak's strip uses the same dash) */
  function perf() {
    hl.innerHTML = '';
    var h = Math.round(g.Ha), d = '';
    for (var y = 4; y < h; y += 16) d += 'M1 ' + y + 'v8';
    var svg = el('svg', { width: 2, height: h, viewBox: '0 0 2 ' + h }, hl);
    el('path', { d: d, stroke: '#6CB4E6', 'stroke-width': '2', fill: 'none' }, svg);
  }
  function layout() {
    geo();
    perf();
    var s = sl.style;
    s.setProperty('--xs', px(g.Xs)); s.setProperty('--d', px(g.D));
    var th = ctext.offsetHeight || 124;                       /* the three card lines, centred vertically on the card */
    s.setProperty('--cl', '24px'); s.setProperty('--ct', px(g.ct + Math.max(16, (g.ch - th) / 2))); s.setProperty('--cwid', px(g.Xs - 48)); s.setProperty('--ha', px(g.Ha));
    s.setProperty('--chw', px(g.chw));
    CH.forEach(function (c) { chipShape(c, g.chw); });
    chips.__t = null;
    /* B6: 'Expected Q4 2026' centred on the slab; read once here, never per frame (transforms do not move offsetTop) */
    s.setProperty('--sgt', px(g.Ha / 2 - (sq.offsetTop + sq.offsetHeight / 2)));
    sig = Math.round(g.Xf * 10) + '|' + Math.round(g.f * 10) + '|' + g.W + '|' + g.Ha;
  }
  layout();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); if (lastP != null) render(lastP); });
  T.onResize(function () { layout(); if (lastP != null) render(lastP); });
  var lastP = null;

  function render(p) {
    lastP = p;
    var calm = ctx.reducedMotion();
    var G = T.G || { dx: 0, rest: 0 };
    if (Math.round((T.W / 2 + G.dx) * 10) + '|' + Math.round(G.rest * 10) + '|' + T.W + '|' + (T.art.clientHeight || (T.H - 224)) !== sig) layout();

    /* reduced motion: each beat shows its reading state, and the whole layer cross-fades at the beat's edges */
    var span = null, ur = 0;
    if (p < bd[1]) { span = bd; ur = 0.3; } else if (p < bw[1]) { span = bw; ur = 0.8; } else if (p < bt[1]) { span = bt; ur = 0.56; }
    else if (p >= bn[0] && p < bn[1]) { span = bn; ur = 0.9; } else if (p >= bc[0]) { span = bc; ur = 0.9; }
    var pe = (calm && span) ? span[0] + ur * (span[1] - span[0]) : p;
    put(sl, calm ? (span ? M.cue(p, span[0], span[1], 0.12, 0.12, span === bd, span === bc) : 0) : 1);

    var u1 = R(pe, bd[0], bd[1]), u2 = R(pe, bw[0], bw[1]), u3 = R(pe, bt[0], bt[1]), u5 = R(pe, bn[0], bn[1]), u6 = R(pe, bc[0], bc[1]);
    var P5 = IO(R(u5, 0.08, 0.38)), P6 = E(R(u6, 0, 0.2));      /* B5: the pane shrinks early so the chips have room by u 0.25; B6: the sheet comes back fast, so the stamp has a slab */
    var showA = pe < a, showB = pe >= b;                      /* under the peak's panes this layer is hidden: they would show in the gap */
    var W = g.W, Ha = g.Ha, Xs = g.Xs, Xf = g.Xf, f = g.f;

    /* ---------- beats 1 to 3: slab, peel, card, pane ---------- */
    var th = 0, tx = 0, ty = 0, sx = 1, sy = 1, hx = Xs, dO = 0, dth = 180, dlt = 0, oIn = 0, hF = 0, cardO = 1;
    if (showA) {
      /* the flap closes first (u3 0 to 0.16); only then does the sheet cut down to a file card, so the fold never squashes */
      th = pe < bw[0] ? 0 : pe < bw[1] ? 180 * IO(R(u2, 0.08, 0.6)) : 180 * (1 - IO(R(u3, 0, 0.16)));
      var s3 = IO(R(u3, 0.17, 0.36));
      /* B2 to B3: the sheet slides down 40 px and dims to 0.85 over u2 0.9 to 1, then comes back as the card (opacity, u3 0 to 0.35) on the way down to its seat */
      var sj = calm ? 0 : E(R(u2, 0.9, 1)), slide = 40 * sj;
      oIn = 0.15 * sj * (1 - E(R(u3, 0, 0.35)));
      /* B3 to B4: lift and scale about the top-right corner (the dog-ear), then fade; the slab (split.js) comes in over it */
      hF = calm ? 0 : E(R(u3, 0.83, 1.0));      /* fold sequence, 50 percent points: ear opens p 0.4035 (u3 0.825, in-out), card lifts p 0.4074, slab p 0.4116, card gone p 0.4132 */
      cardO = calm ? 1 : 1 - E(R(u3, 0.88, 0.99));
      var sH = 1 + 0.12 * hF;
      ty = L(slide, g.ct, s3) - 12 * hF;
      tx = Xs * (1 - sH);
      sx = sH; sy = L(1, g.ch / Ha, s3) * sH;
      hx = tx + sx * Xs;
      dO = E(R(u3, 0.12, 0.2));                               /* the dog-ear lands where the flap landed */
      dlt = calm ? 0 : IO(R(u3, 0.77, 0.88)); dth = 180 * (1 - dlt);     /* then folds open from its tip into the peak's crease */
    } else if (showB) {
      var xL = pe < bn[1] ? L(Xf - f, g.SL, P5) : L(g.SL, Xs, P6);
      sx = xL / Xs; hx = xL;
    }
    var on = showA || showB;
    put(obj, on ? (showA ? (1 - oIn) * cardO : 1) : 0, 'translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0) scale(' + sx.toFixed(5) + ',' + sy.toFixed(5) + ')');
    /* the perforation: 0.7 like the peak's strip; in B5 the cool rule is the seam, so it is off there and returns in B6 as the cool pane fades (u6 0.4 to 0.7) */
    var hlO = showA ? cardO : (showB && pe >= bc[0]) ? IO(R(u6, 0.4, 0.7)) : 0;
    put(hl, on ? 0.7 * hlO : 0, 'translate3d(' + (hx + 7).toFixed(2) + 'px,0,0)');

    /* the peel: the flap rotates about the fold (the corner box's diagonal); a dark hole shows where the corner was; the underside carries the founders' line.
       The cool fold edge (the one line on the peel) fades in with the lift and out as it lies back; no shade band (5d round 2). */
    var open = showA && th > 0.4;
    put(hole, open ? 1 : 0);
    var fv = open ? 'visible' : 'hidden';
    if (flap.__v !== fv) { flap.style.visibility = fv; flap.__v = fv; }
    var ft = 'rotate(45deg) rotateX(' + (-th).toFixed(2) + 'deg) rotate(-45deg)';
    if (flap.__t !== ft) { flap.style.transform = ft; flap.__t = ft; }   /* no opacity on the flap: it would flatten the fold */
    put(under, E(R(th, 100, 150)), 'translate3d(0,0,0)');
    /* the founders' three lines enter once the flap lies flat, one by one at u2 0.62, 0.70, 0.78 (10 px rise, ease-out) */
    UL.forEach(function (n, i) {
      var t = calm ? 1 : R(u2, 0.62 + 0.08 * i, 0.72 + 0.08 * i), k = E(t);
      put(n, (i === 1 ? 1 : 0.8) * k, 'translate3d(0,' + ((1 - k) * 10).toFixed(2) + 'px,0)');
    });
    var fe = showA ? E(R(th, 10, 60)) : 0;
    put(fold, fe);

    /* the card's dog-ear (a small peel on its top-right) and the cool diagonal that turns upright into the peak's crease, same 45 degrees as the B2 fold */
    put(dog, dO * cardO, 'translate3d(' + (hx - 32).toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0)');
    var dopen = dO > 0 && dth > 0.4;
    put(dhole, dopen ? 1 : 0);
    var dv = dopen ? 'visible' : 'hidden';
    if (dflap.__v !== dv) { dflap.style.visibility = dv; dflap.__v = dv; }
    var dt = 'rotate(45deg) rotateX(' + (-dth).toFixed(2) + 'deg) rotate(-45deg)';
    if (dflap.__t !== dt) { dflap.style.transform = dt; dflap.__t = dt; }
    var ang = -45 * (1 - dlt), len = L(45 / Ha, 1, dlt);
    var dgx = L(hx - 32, Xf, dlt), dgy = L(ty, 0, dlt);       /* the diagonal turns upright and slides to the peak's fold; no line before the hand-over */
    put(dgl, dO * cardO * (calm ? 0 : E(R(u3, 0.766, 0.78)) * (1 - E(R(u3, 0.78, 0.80)))), 'translate3d(' + dgx.toFixed(2) + 'px,' + dgy.toFixed(2) + 'px,0) rotate(' + ang.toFixed(2) + 'deg) scaleY(' + len.toFixed(4) + ')');

    /* "$350M": greets, lifts a little as the slab is read, leaves as the corner lifts */
    var bigO = showA ? 1 - E(R(u2, 0, 0.14)) : 0;
    var by = calm ? 0 : -16 * E(R(u1, 0, 0.9));
    put(big, bigO, 'translate3d(0,' + by.toFixed(2) + 'px,0)');
    put(bigNote, bigO ? 0.72 : 0); put(bigNum, bigO ? 1 : 0);

    /* the card's words (Tigris's own), by importance, exits plain and quick before the sheet grows */
    /* each line fades and rises 10 px into place (ease-out), and leaves by a plain quick fade */
    function cline(n, a0, dy) {
      var tin = !showA ? 0 : calm ? 1 : R(u3, a0, a0 + 0.18), tout = calm ? 0 : R(u3, 0.766, 0.80);
      put(n, E(tin) * (1 - E(tout)), 'translate3d(0,' + (calm ? 0 : (1 - E(tin)) * dy).toFixed(2) + 'px,0)');
    }
    cline(c1, 0.34, 10); cline(c2, 0.44, 10); cline(c3, 0.54, 10);   /* stagger 0.10 of the beat, a 10 px rise; the words go first when the card leaves (u3 0.766 to 0.80) */

    /* ---------- beats 5 and 6 ---------- */
    var xcB = 0;
    if (showB) {
      var xl = pe < bn[1] ? L(Xf - f, g.SL, P5) : L(g.SL, Xs, P6);
      var gap = pe < bn[1] ? 2 * f * (1 - P5) : 0;     /* the gap the peak left closes as the warm pane shrinks */
      xcB = xl + gap;
      var cO = pe < bc[0] ? 1 : 1 - IO(R(u6, 0.4, 0.7));
      put(cp, cO, 'translate3d(0,0,0) scaleX(' + Math.max(0.0001, (W - xcB) / W).toFixed(5) + ')');
      put(rl, cO, 'translate3d(' + (xcB - 1).toFixed(2) + 'px,0,0)');
    } else { put(cp, 0); put(rl, 0); }

    /* the four chips labelled "planned", by order: each slides in 16 px from the right (ease-out) into its own slot, 0.05 of the beat apart, then floats 12 px and creeps 10 px; all four are on screen by u 0.25 */
    var chipsO = showB ? (pe < bc[0] ? 1 : 1 - E(R(u6, 0, 0.22))) : 0;
    var creep = calm ? 0 : -10 * R(u5, 0, 1);   /* a 6 px creep toward the pane edge over the beat; held through beat 6 */
    put(chips, chipsO, 'translate3d(' + ((pe < bc[0] ? 0 : Math.min(g.chMax, xcB - g.xcEnd)) + creep).toFixed(2) + 'px,0,0)');
    CH.forEach(function (c, i) {
      var k = showB ? R(u5, 0.08 + 0.05 * i, 0.34 + 0.05 * i) : 0, e = E(k);
      var fl = calm ? 0 : 12 * Math.sin(2 * Math.PI * R(u5, 0.34 + 0.05 * i, 1));   /* then an 8 px float, one slow cycle to the end of the beat (0 at u5 1) */
      put(c, E(R(k, 0, 0.25)), 'translate3d(' + (g.cx[i] + (calm ? 0 : (1 - e) * 16)).toFixed(2) + 'px,' + (g.cy[i] + fl).toFixed(2) + 'px,0)');
    });

    /* plain words in reading order once the slab is back (u6 0.2): 'Not closed.' leads (16 px rise on the spring), the rest follow by importance, smaller rises; all in by u6 0.46, then hold */
    line(sn, showB ? R(u6, 0.18, 0.32) : 0, 0, calm, 16);
    line(sq, showB ? R(u6, 0.24, 0.38) : 0, 0, calm, 10);
    line(sa, showB ? R(u6, 0.28, 0.42) : 0, 0, calm, 8);
    line(hc, showB ? R(u6, 0.32, 0.46) : 0, 0, calm, 8);
  }
  var unsub = ctx.timeline.subscribe(render);
  return { destroy: function () { unsub(); } };
});
