// Shared type layout for every hero style: three lines, each style with its own typeface.
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

export const LINES = ['interactive', 'content', 'at scale'];
export const TARGET_WIDTH = 10;
export const MAX_LETTERS = 32;

const cache = new Map();
export function loadFont(name) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`/hero/${name}.json`).then((r) => r.json()).then((json) => ({ font: new Font(json), kern: json.kern || {}, res: json.resolution })));
  }
  return cache.get(name);
}

// Tallest letter of each line (i-dot, l, t), as a fraction of the font size, measured from the font files.
const TOP = [1.007, 0.858, 1.0];

// Lay the three lines out so the widest one spans `width`, with `pad` clear space between lines (no overlap, however
// large the middle word is), then centre the whole block on y = 0. `fonts` and `sizes` are per line.
// Returns one record per letter: character, word index, glyph origin (x, baseline y) and size.
export function placeLetters(fonts, sizes, { width = TARGET_WIDTH, pad = 0.5, space = 0.3 } = {}) {
  const lines = LINES.map((text, li) => {
    const { font, kern, res } = fonts[li];
    const size = sizes[li];
    let pen = 0;
    const glyphs = [];
    [...text].forEach((ch, ci) => {
      if (ch === ' ') { pen += space * size; return; }
      glyphs.push({ ch, pen });
      pen += (font.data.glyphs[ch].ha * size) / res;
      const next = text[ci + 1];
      if (next && kern[ch + next]) pen += (kern[ch + next] * size) / res;
    });
    return { glyphs, width: pen, size, font };
  });
  const scale = width / Math.max(...lines.map((l) => l.width));
  const eff = lines.map((l) => l.size * scale);
  // The middle word sits on y = 0; the other two clear it by `pad`; then shift so the block's middle is y = 0.
  const base = [eff[1] * TOP[1] + pad, 0, -(pad + eff[2] * TOP[2])];
  const top = base[0] + eff[0] * TOP[0];
  const mid = (top + base[2]) / 2;
  const baselines = base.map((y) => y - mid);
  const letters = [];
  lines.forEach((line, li) => {
    line.glyphs.forEach((g) => {
      letters.push({ ch: g.ch, word: li, font: line.font, size: eff[li], x: (g.pen - line.width / 2) * scale, y: baselines[li], index: letters.length });
    });
  });
  return { letters, scale, height: top - base[2] };
}

// Extrude one letter, centre it on its bounding box, and return the pivot in headline space.
export function extrudeLetter(l, opts) {
  const geo = new TextGeometry(l.ch, { font: l.font, size: l.size, ...opts(l.size) });
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const c = { x: (bb.min.x + bb.max.x) / 2, y: (bb.min.y + bb.max.y) / 2, z: (bb.min.z + bb.max.z) / 2 };
  const raw = { minZ: bb.min.z, maxZ: bb.max.z };
  geo.translate(-c.x, -c.y, -c.z);
  return { geo, pivot: [l.x + c.x, l.y + c.y, 0], half: (bb.max.y - bb.min.y) / 2, halfW: (bb.max.x - bb.min.x) / 2, raw, centre: c };
}

// Small deterministic random numbers, so shards and parts look the same on every visit.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

// One shared set of letters for every style: same glyphs, same places, so styles morph in place.
// Each letter carries its 2D contours (centred on its pivot) and an extruded, bevelled solid for the 3D styles.
let baseCache = null;
export function getBase() {
  if (!baseCache) baseCache = (async () => {
    const { ShapeUtils } = await import('three');
    const [sans, serif] = await Promise.all([loadFont('sans'), loadFont('serif')]);
    const { letters } = placeLetters([sans, serif, sans], [0.85, 1.9, 0.85]);
    return letters.map((l) => {
      const shapes = l.font.generateShapes(l.ch, l.size);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      shapes.forEach((s) => s.getPoints(4).forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }));
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      shapes.forEach((s) => { s.curves.forEach((c) => shiftCurve(c, -cx, -cy)); s.holes.forEach((h) => h.curves.forEach((c) => shiftCurve(c, -cx, -cy))); });
      const contours = (div) => {
        const out = [];
        shapes.forEach((s) => {
          const outer = s.getPoints(div);
          out.push({ pts: outer, hole: false, cw: ShapeUtils.isClockWise(outer) });
          s.holes.forEach((h) => { const pts = h.getPoints(div); out.push({ pts, hole: true, cw: ShapeUtils.isClockWise(pts) }); });
        });
        return out;
      };
      return { ...l, shapes, contours, pivot: [l.x + cx, l.y + cy, 0], half: (maxY - minY) / 2, halfW: (maxX - minX) / 2 };
    });
  })();
  return baseCache;
}
function shiftCurve(c, dx, dy) {
  ['v0', 'v1', 'v2', 'v3'].forEach((k) => { if (c[k]) { c[k].x += dx; c[k].y += dy; } });
}

// The same random order is never used twice in a row: each change picks a fresh one.
export function letterDelays(count, words, rand = Math.random) {
  // Most letters change in a scattered order; "content" starts later and gets the longer, bigger moment.
  return Array.from({ length: count }, (_, i) => (words[i] === 1 ? 0.28 + rand() * 0.3 : rand() * 0.42));
}
