// Shared type layout for every hero style: three lines, each style with its own typeface.
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

export const LINES = ['Interactive', 'experiences', 'at scale'];
export const TARGET_WIDTH = 10;
export const MAX_LETTERS = 32;

const cache = new Map();
export function loadFont(name) {
  if (!cache.has(name)) {
    cache.set(name, fetch(`/hero/${name}.json`).then((r) => r.json()).then((json) => ({ font: new Font(json), kern: json.kern || {}, res: json.resolution })));
  }
  return cache.get(name);
}

// Lay the three lines out at a common width. `fonts` and `sizes` are per line.
// Returns one record per letter: character, word index, glyph origin (x, baseline y) and size.
export function placeLetters(fonts, sizes, { width = TARGET_WIDTH, gap = 1.14, space = 0.3 } = {}) {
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
  const lineGap = gap * lines[0].size * scale;
  const baselines = [lineGap, 0, -lineGap * 0.98];
  const letters = [];
  lines.forEach((line, li) => {
    line.glyphs.forEach((g) => {
      letters.push({ ch: g.ch, word: li, font: line.font, size: line.size * scale, x: (g.pen - line.width / 2) * scale, y: baselines[li], index: letters.length });
    });
  });
  return { letters, scale };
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
