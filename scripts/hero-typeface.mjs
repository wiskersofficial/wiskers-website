// Builds the small typeface JSON files the home hero extrudes into 3D letters.
// Only the glyphs the headline uses are kept, plus kerning for its letter pairs.
// Usage: node scripts/hero-typeface.mjs <path to opentype.module.js from opentype.js 1.3.4>
// Fonts: @fontsource/dm-sans (700) and @fontsource/dm-serif-display (italic), both SIL OFL.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const opentype = (await import(pathToFileURL(resolve(process.argv[2])).href)).default;

// Each style of the hero has its own typeface. Fonts come from @fontsource packages (all SIL OFL):
// found in node_modules, or unpacked under FONTSOURCE_DIR/<name>/package (npm pack @fontsource/<name>).
const WORDS = ['Interactive', 'experiences', 'at', 'scale'];
const font = (name, file) => {
  const local = resolve(root, 'node_modules/@fontsource', name, 'files', file);
  return process.env.FONTSOURCE_DIR ? resolve(process.env.FONTSOURCE_DIR, name, 'package/files', file) : local;
};
const jobs = [
  { out: 'sans.json', src: font('dm-sans', 'dm-sans-latin-700-normal.woff') },
  { out: 'serif.json', src: resolve(root, 'node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-italic.woff') },
  { out: 'engrave.json', src: font('playfair-display', 'playfair-display-latin-700-normal.woff') },
  { out: 'engrave-italic.json', src: font('playfair-display', 'playfair-display-latin-700-italic.woff') },
  { out: 'chrome.json', src: font('michroma', 'michroma-latin-400-normal.woff') },
  { out: 'paper.json', src: font('unbounded', 'unbounded-latin-800-normal.woff') },
].map((j) => ({ ...j, words: WORDS }));

for (const job of jobs) {
  const buf = readFileSync(job.src);
  const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const scale = 100000 / ((font.unitsPerEm || 2048) * 72);
  const r = (v) => Math.round(v * scale);
  const chars = [...new Set(job.words.join(''))];
  const glyphs = {};
  for (const ch of chars) {
    const g = font.charToGlyph(ch);
    let o = '';
    for (const c of g.path.commands) {
      const t = c.type.toLowerCase() === 'c' ? 'b' : c.type.toLowerCase();
      o += t + ' ';
      if (c.x !== undefined) o += r(c.x) + ' ' + r(c.y) + ' ';
      if (c.x1 !== undefined) o += r(c.x1) + ' ' + r(c.y1) + ' ';
      if (c.x2 !== undefined) o += r(c.x2) + ' ' + r(c.y2) + ' ';
    }
    glyphs[ch] = { ha: r(g.advanceWidth), x_min: r(g.xMin ?? 0), x_max: r(g.xMax ?? 0), o: o.trim() };
  }
  const kern = {};
  for (const w of job.words) for (let i = 0; i < w.length - 1; i++) {
    const k = font.getKerningValue(font.charToGlyph(w[i]), font.charToGlyph(w[i + 1]));
    if (k) kern[w[i] + w[i + 1]] = r(k);
  }
  const json = { glyphs, kern, familyName: font.getEnglishName('fullName'), ascender: r(font.ascender), descender: r(font.descender), underlinePosition: 0, underlineThickness: 0, boundingBox: { xMin: 0, xMax: 0, yMin: 0, yMax: 0 }, resolution: 1000 };
  writeFileSync(resolve(root, 'public/hero', job.out), JSON.stringify(json));
  console.log(job.out, chars.join(''), Object.keys(kern).length, 'kern pairs', JSON.stringify(json).length, 'bytes');
}
