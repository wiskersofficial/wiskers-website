// Blueprint: the headline is drafted, not rendered. Construction guides sweep in, then each letter's
// front outline, depth edges and back outline are drawn, then a hatch fill. "experiences" is drafted
// letter by letter with a glowing pen tip; the other words are drawn all at once, like a plotter.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, Float32BufferAttribute, Sprite, SpriteMaterial, CanvasTexture, AdditiveBlending, Vector3 } from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { COMMON } from '../shaders.js';
import { loadFont, placeLetters, MAX_LETTERS } from '../text.js';

const HATCH_VERT = /* glsl */ `
attribute float aLetter;
uniform float uHatch[${MAX_LETTERS}];
varying float vH;
varying vec3 vP;
void main() { vH = uHatch[int(aLetter + 0.5)]; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const HATCH_FRAG = COMMON + /* glsl */ `
varying float vH;
varying vec3 vP;
void main() {
  vec2 p = gl_FragCoord.xy / uDpr;
  float d = abs(fract((p.x - p.y) / 7.0) - 0.5) * 7.0;
  float line = 1.0 - smoothstep(0.5, 1.3, d);
  float sweep = smoothstep(vH * 1.4 - 0.2, vH * 1.4 - 0.4, (vP.y + 0.6) / 1.2 * 0.5 + 0.25);
  gl_FragColor = vec4(vec3(0.75, 0.92, 1.0), (line * 0.32 + 0.05) * sweep);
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

export async function createPrint(ctx) {
  // Same type and layout as glass, so the glass later fills exactly the drawn outlines.
  const [sans, serif] = await Promise.all([loadFont('sans'), loadFont('serif')]);
  const { letters } = placeLetters([sans, serif, sans], [1, 1.2, 1]);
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
    uniforms: { ...ctx.shared, uHatch: { value: new Array(MAX_LETTERS).fill(1) } },
  });
  const hatch = hatchMat.uniforms.uHatch.value;

  const items = letters.map((l) => {
    const shapes = l.font.generateShapes(l.ch, l.size);
    const contours = [];
    shapes.forEach((s) => { contours.push(s.getPoints(6)); s.holes.forEach((h) => contours.push(h.getPoints(6))); });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    contours.flat().forEach((p) => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, hz = 0.15 * l.size;
    const seg = [];
    const path = [];
    const push = (a, b) => { seg.push(a.x, a.y, a.z, b.x, b.y, b.z); path.push([a, b]); };
    const v = (p, z) => new Vector3(p.x - cx, p.y - cy, z);
    contours.forEach((c) => { for (let i = 0; i < c.length - 1; i++) push(v(c[i], hz), v(c[i + 1], hz)); });
    contours.forEach((c) => {
      for (let i = 1; i < c.length - 1; i++) {
        const a = c[i - 1], b = c[i], d = c[i + 1];
        const t1 = Math.atan2(b.y - a.y, b.x - a.x), t2 = Math.atan2(d.y - b.y, d.x - b.x);
        let turn = Math.abs(t2 - t1); if (turn > Math.PI) turn = 2 * Math.PI - turn;
        if (turn > 0.6) push(v(b, hz), v(b, -hz));
      }
    });
    contours.forEach((c) => { for (let i = 0; i < c.length - 1; i++) push(v(c[i], -hz), v(c[i + 1], -hz)); });
    const geo = new LineSegmentsGeometry().setPositions(seg);
    const hero = l.word === 1;
    const mat = mkLine(hero ? 2.2 : 1.6, hero ? 0xffffff : 0xdff3ff, 1);
    const lines = new LineSegments2(geo, mat);
    lines.computeLineDistances();
    const ends = geo.attributes.instanceDistanceEnd;
    const total = ends.getX(ends.count - 1);
    const sg = new ShapeGeometry(shapes, 6);
    sg.translate(-cx, -cy, hz);
    sg.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(sg.attributes.position.count).fill(l.index), 1));
    const fill = new Mesh(sg, hatchMat);
    const holder = new Object3D();
    const mesh = new Object3D();
    mesh.add(lines, fill);
    holder.add(mesh);
    holder.position.set(l.x + cx, l.y + cy, 0);
    root.add(holder);
    return { holder, mesh, lines, mat, total, path, letter: l, half: (maxY - minY) / 2, pivot: [l.x + cx, l.y + cy, 0], minX: l.x + minX, maxX: l.x + maxX, baseY: l.y, size: l.size };
  });
  const words = [0, 1, 2].map((w) => items.filter((it) => it.letter.word === w));

  // Construction guides for each line: baseline, x-height and cap height, end ticks, and a cross at every letter.
  const guides = words.map((list) => {
    const x0 = Math.min(...list.map((it) => it.minX)) - 0.45, x1 = Math.max(...list.map((it) => it.maxX)) + 0.45;
    const y = list[0].baseY, s = list[0].size;
    const seg = [];
    [0, 0.5, 0.7].forEach((h) => seg.push(x0, y + h * s, 0, x1, y + h * s, 0));
    seg.push(x0 + 0.2, y - 0.12 * s, 0, x0 + 0.2, y + 0.82 * s, 0, x1 - 0.2, y - 0.12 * s, 0, x1 - 0.2, y + 0.82 * s, 0);
    list.forEach((it) => { const [px, py] = it.pivot; const k = 0.07; seg.push(px - k, py, 0, px + k, py, 0, px, py - k, 0, px, py + k, 0); });
    const geo = new LineSegmentsGeometry().setPositions(seg);
    const g = new LineSegments2(geo, mkLine(1, 0x9fd4f5, 0.5));
    g.computeLineDistances();
    const ends = geo.attributes.instanceDistanceEnd;
    root.add(g);
    return { g, total: ends.getX(ends.count - 1) };
  });

  const pen = new Sprite(new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  pen.scale.setScalar(0.45);
  pen.visible = false;
  root.add(pen);
  const tmp = new Vector3();
  function penAt(it, d) {
    let acc = 0;
    for (const [a, b] of it.path) {
      const len = a.distanceTo(b);
      if (acc + len >= d) { tmp.lerpVectors(a, b, (d - acc) / Math.max(len, 1e-6)); it.mesh.localToWorld(tmp); root.worldToLocal(tmp); return tmp; }
      acc += len;
    }
    return null;
  }
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const draw = (it, k, opacity = 1) => { it.mat.dashSize = k * it.total * 1.001; it.mat.opacity = opacity; hatch[it.letter.index] = clamp01((k - 0.85) / 0.15) * opacity; };

  return {
    key: 'print', name: 'Blueprint', tone: 'light', bg: 5, bgMode: 5, bgDraw: true, root, items, materials: [hatchMat, ...lineMats],
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); },
    reset() { items.forEach((it) => draw(it, 1)); guides.forEach((g) => { g.g.material.dashSize = g.total * 1.01; g.g.material.opacity = 0.5; }); pen.visible = false; },
    enter(w, u) {
      const g = guides[w];
      g.g.material.dashSize = clamp01(u / 0.35) * g.total * 1.01;
      g.g.material.opacity = 0.5;
      const list = words[w];
      if (w === 1) {
        let active = null;
        list.forEach((it, i) => {
          const k = clamp01((u - 0.12 - i * 0.068) / 0.2);
          draw(it, k);
          if (k > 0 && k < 1) active = [it, k];
        });
        pen.visible = !!active;
        if (active) { const p = penAt(active[0], active[1] * active[0].total); if (p) pen.position.copy(p); }
      } else {
        list.forEach((it) => draw(it, clamp01((u - 0.2) / 0.7)));
      }
    },
    exit(w, u) {
      const fade = 1 - clamp01((u - 0.55) / 0.45);
      words[w].forEach((it) => draw(it, 1, fade));
      guides[w].g.material.opacity = 0.5 * fade;
      if (w === 1) pen.visible = false;
    },
  };
}
