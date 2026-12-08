// Blueprint: the headline is drafted in 2D. Construction guides sweep in, each letter's outline is drawn by
// its own pen in a scattered order, then hatched. Behind it, faint sketches of a phone and a desktop screen
// carry annotations of the signals an experience records. It leaves by fading as glass fills the outlines.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, Float32BufferAttribute, Sprite, SpriteMaterial, CanvasTexture, AdditiveBlending, Vector3, LinearFilter } from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { COMMON } from '../shaders.js';
import { getBase, MAX_LETTERS } from '../text.js';

const HATCH_VERT = /* glsl */ `
attribute float aLetter;
uniform float uHatch[${MAX_LETTERS}];
uniform float uHalf[${MAX_LETTERS}];
varying float vH;
varying float vY;
void main() { int i = int(aLetter + 0.5); vH = uHatch[i]; vY = position.y / max(uHalf[i], 0.01) * 0.5 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const HATCH_FRAG = COMMON + /* glsl */ `
varying float vH;
varying float vY;
void main() {
  vec2 p = gl_FragCoord.xy / uDpr;
  float d = abs(fract((p.x - p.y) / 7.0) - 0.5) * 7.0;
  float line = 1.0 - smoothstep(0.5, 1.3, d);
  float show = step(vY, vH * 1.2 - 0.1);
  gl_FragColor = vec4(vec3(0.75, 0.92, 1.0), (line * 0.34 + 0.06) * show * (1.0 + max(vH - 1.0, 0.0) * 1.5));
}
`;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(200,235,255,0.8)'); r.addColorStop(1, 'rgba(120,200,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

// Faint technical sketches for the background: screens with annotated signals. Illustrative, not data.
function drawSketches(w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 1.1; g.lineJoin = 'round';
  g.font = '500 11px "DM Sans", system-ui, sans-serif';
  const portrait = h > w;
  const u = Math.min(w, h) / 100;
  const rr = (x, y, ww, hh, r) => { g.beginPath(); g.roundRect(x, y, ww, hh, r); g.stroke(); };
  const note = (x, y, tx, ty, text) => {
    g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(x + 3, y); g.lineTo(tx - 4, ty); g.stroke();
    g.fillText(text, tx, ty + 4);
  };
  const dim = (x1, y1, x2, y2, text) => {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    [[x1, y1], [x2, y2]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.stroke(); });
    g.fillText(text, (x1 + x2) / 2 - g.measureText(text).width / 2, (y1 + y2) / 2 - 5);
  };
  // Phone.
  const pw = 17 * u, ph = 34 * u;
  const px = portrait ? w * 0.06 : w * 0.06, py = portrait ? h * 0.06 : h * 0.22;
  rr(px, py, pw, ph, 3.4 * u);
  rr(px + pw * 0.36, py + 1.2 * u, pw * 0.28, 1.4 * u, 0.7 * u);
  rr(px + 1.6 * u, py + 5 * u, pw - 3.2 * u, 9 * u, 1 * u);
  for (let i = 0; i < 3; i++) rr(px + 1.6 * u, py + 15.5 * u + i * 4.6 * u, pw - 3.2 * u, 3.6 * u, 0.8 * u);
  rr(px + 3 * u, py + ph - 5.6 * u, pw - 6 * u, 3.2 * u, 1.6 * u);
  note(px + pw * 0.7, py + 17.3 * u, px + pw + 4 * u, py + 13 * u, 'tapped: pricing');
  note(px + pw * 0.5, py + ph - 4 * u, px + pw + 4 * u, py + ph - 1 * u, 'chose: Plan B');
  note(px + pw * 0.3, py + 9 * u, px + pw + 4 * u, py + 6 * u, 'dwell 6.4 s');
  dim(px, py + ph + 3 * u, px + pw, py + ph + 3 * u, '390');
  // Desktop.
  const dw = 34 * u, dh = 22 * u;
  const dx = portrait ? w - dw - w * 0.06 : w - dw - w * 0.05, dy = portrait ? h * 0.7 : h * 0.16;
  rr(dx, dy, dw, dh, 1.4 * u);
  g.beginPath(); g.moveTo(dx, dy + 2.6 * u); g.lineTo(dx + dw, dy + 2.6 * u); g.stroke();
  [0, 1, 2].forEach((i) => { g.beginPath(); g.arc(dx + 1.6 * u + i * 1.6 * u, dy + 1.3 * u, 0.45 * u, 0, Math.PI * 2); g.stroke(); });
  rr(dx + 2 * u, dy + 4.5 * u, dw * 0.55, 8 * u, 0.8 * u);
  rr(dx + dw * 0.63, dy + 4.5 * u, dw * 0.31, 15 * u, 0.8 * u);
  [0, 1, 2].forEach((i) => rr(dx + 2 * u + i * 6.4 * u, dy + 14 * u, 5.4 * u, 5.4 * u, 0.6 * u));
  note(dx + 8 * u, dy + 16.5 * u, dx - 20 * u, dy + dh + 5 * u, 'replayed demo ×2');
  note(dx + dw * 0.78, dy + 9 * u, dx + dw * 0.4, dy - 4 * u, 'scrolled 82%');
  dim(dx + dw + 2.5 * u, dy, dx + dw + 2.5 * u, dy + dh, '1440');
  // Signal flow.
  const fy = portrait ? h * 0.92 : h * 0.86, fx = w * (portrait ? 0.08 : 0.3), step = (portrait ? w * 0.84 : w * 0.4) / 4;
  ['view', 'explore', 'choose', 'signal'].forEach((t, i) => {
    const x = fx + i * step;
    rr(x, fy - 2.2 * u, step * 0.7, 4.4 * u, 2.2 * u);
    g.fillText(t, x + step * 0.35 - g.measureText(t).width / 2, fy + 4);
    if (i < 3) { g.beginPath(); g.moveTo(x + step * 0.72, fy); g.lineTo(x + step * 0.98, fy); g.lineTo(x + step * 0.94, fy - 3); g.moveTo(x + step * 0.98, fy); g.lineTo(x + step * 0.94, fy + 3); g.stroke(); }
  });
  if (!portrait) {
    // A little engagement chart.
    const cx = w * 0.06, cy = h * 0.84;
    g.beginPath(); g.moveTo(cx, cy - 10 * u); g.lineTo(cx, cy); g.lineTo(cx + 18 * u, cy); g.stroke();
    [3, 6, 4.5, 8, 7, 9.5].forEach((v, i) => rr(cx + 1.5 * u + i * 2.8 * u, cy - v * u, 1.6 * u, v * u, 0.3 * u));
    g.fillText('attention by section', cx, cy + 14);
  }
  const tex = new CanvasTexture(c);
  tex.minFilter = LinearFilter; tex.generateMipmaps = false;
  return tex;
}

export async function createPrint(ctx) {
  const letters = await getBase();
  const root = new Object3D();
  const lineMats = [];
  const mkLine = (width, color, opacity) => {
    const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity, dashed: true, dashSize: 0, gapSize: 1e5, depthWrite: false });
    m.resolution.copy(ctx.lineRes);
    lineMats.push(m);
    return m;
  };
  const hatchMat = new ShaderMaterial({
    vertexShader: HATCH_VERT, fragmentShader: HATCH_FRAG, transparent: true, depthWrite: false,
    uniforms: { ...ctx.shared, uHatch: { value: new Array(MAX_LETTERS).fill(1) }, uHalf: { value: new Array(MAX_LETTERS).fill(1) } },
  });
  const hatch = hatchMat.uniforms.uHatch.value;
  const glow = glowTexture();
  const items = letters.map((l) => {
    hatchMat.uniforms.uHalf.value[l.index] = l.half;
    const seg = [], path = [];
    l.contours(8).forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) { const a = new Vector3(pts[i].x, pts[i].y, 0), b = new Vector3(pts[i + 1].x, pts[i + 1].y, 0); seg.push(a.x, a.y, 0, b.x, b.y, 0); path.push([a, b]); } });
    const hero = l.word === 1;
    const lines = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), mkLine(hero ? 2.2 : 1.7, 0xffffff, 1));
    lines.computeLineDistances();
    const ends = lines.geometry.attributes.instanceDistanceEnd;
    const sg = new ShapeGeometry(l.shapes, 6);
    sg.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(sg.attributes.position.count).fill(l.index), 1));
    const fill = new Mesh(sg, hatchMat);
    const pen = new Sprite(new SpriteMaterial({ map: glow, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    pen.scale.setScalar(0.38); pen.visible = false;
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(fill, lines, pen);
    root.add(holder);
    return { holder, lines, mat: lines.material, total: ends.getX(ends.count - 1), path, pen, letter: l, half: l.half, pivot: l.pivot };
  });
  const words = [0, 1, 2].map((w) => items.filter((it) => it.letter.word === w));

  // Construction guides for each line: baseline, x-height and cap height, end ticks, and a cross at every letter.
  const guides = words.map((list) => {
    const x0 = Math.min(...list.map((it) => it.pivot[0] - it.letter.halfW)) - 0.5, x1 = Math.max(...list.map((it) => it.pivot[0] + it.letter.halfW)) + 0.5;
    const y = list[0].letter.y, s = list[0].letter.size;
    const seg = [];
    [0, 0.5, 0.7].forEach((hh) => seg.push(x0, y + hh * s, 0, x1, y + hh * s, 0));
    seg.push(x0 + 0.2, y - 0.12 * s, 0, x0 + 0.2, y + 0.82 * s, 0, x1 - 0.2, y - 0.12 * s, 0, x1 - 0.2, y + 0.82 * s, 0);
    list.forEach((it) => { const [px, py] = it.pivot; const k = 0.07; seg.push(px - k, py, 0, px + k, py, 0, px, py - k, 0, px, py + k, 0); });
    const g = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), mkLine(1, 0x9fd4f5, 0.5));
    g.computeLineDistances();
    const ends = g.geometry.attributes.instanceDistanceEnd;
    root.add(g);
    return { g, total: ends.getX(ends.count - 1) };
  });

  const tmp = new Vector3();
  const penAt = (it, d) => {
    let acc = 0;
    for (const [a, b] of it.path) { const len = a.distanceTo(b); if (acc + len >= d) return tmp.lerpVectors(a, b, (d - acc) / Math.max(len, 1e-6)); acc += len; }
    return null;
  };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const draw = (it, k, opacity = 1) => {
    it.mat.dashSize = k * it.total * 1.001; it.mat.opacity = opacity;
    hatch[it.letter.index] = clamp01((k - 0.8) / 0.2) * opacity;
    it.pen.visible = k > 0 && k < 0.8 && opacity > 0.5;
    if (it.pen.visible) { const p = penAt(it, (k / 0.8) * it.total); if (p) it.pen.position.copy(p); }
  };
  let sketchSize = '';
  const ensureSketch = () => {
    const key = `${ctx.lineRes.x}x${ctx.lineRes.y}`;
    if (key === sketchSize || ctx.lineRes.x < 10) return;
    sketchSize = key;
    ctx.decor.value?.dispose?.();
    ctx.decor.value = drawSketches(ctx.lineRes.x, ctx.lineRes.y);
  };
  await document.fonts?.ready;
  ensureSketch();

  return {
    key: 'print', name: 'Blueprint', tone: 'light', bg: 5, bgDraw: true, root, items, materials: [hatchMat, ...lineMats],
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); ensureSketch(); },
    reset() { items.forEach((it) => draw(it, 1)); guides.forEach((g) => { g.g.material.dashSize = g.total * 1.01; g.g.material.opacity = 0.5; }); },
    scene(role, t) {
      guides.forEach((g) => {
        if (role === 'in') { g.g.material.dashSize = clamp01(t / 0.4) * g.total * 1.01; g.g.material.opacity = 0.5; }
        else g.g.material.opacity = 0.5 * (1 - clamp01((t - 0.5) / 0.4));
      });
    },
    // 2D hover: the drawing under the pointer is inked heavier and its hatch fills in.
    hover(it, near) {
      const hero = it.letter.word === 1;
      it.mat.linewidth = (hero ? 2.2 : 1.7) * (1 + near * 0.9);
      if (it.mat.opacity > 0.99 && it.mat.dashSize >= it.total) hatch[it.letter.index] = 1 + near * 0.6;
    },
    // The outline is drawn by a pen, then the hatch fills it.
    morphIn(i, m) { draw(items[i], clamp01((m - 0.15) / 0.85)); },
    // Hold the drawing while glass fills it, then fade.
    morphOut(i, m) { draw(items[i], 1, 1 - clamp01((m - 0.55) / 0.45)); },
  };
}
