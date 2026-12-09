// Laser cut: the letters are cut from a sheet of birch plywood that fills the screen. It slams up into place
// out of the storm; three cutting heads (one per word) trace the letters, each head's first cut struck by the
// last bolt of lightning; the cut pieces knock loose and tumble out, leaving the words as holes through to the
// glowing honeycomb bed. Offcuts from earlier jobs, engraved rulers and registration marks make it a real job.
// Leaves by falling: the whole sheet rushes up past the camera and the paper letters are already there below.
import {
  Mesh, Object3D, ShaderMaterial, ShapeGeometry, ExtrudeGeometry, PlaneGeometry, Vector3, Points, BufferGeometry,
  BufferAttribute, AdditiveBlending, NormalBlending, Sprite, SpriteMaterial, CanvasTexture, TextureLoader,
  MirroredRepeatWrapping, Vector2, Vector4,
} from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { getBase, MAX_LETTERS } from '../text.js';

const HEX = /* glsl */ `
vec2 hexCell(vec2 p) {
  const vec2 sz = vec2(1.0, 1.7320508);
  vec2 a = mod(p, sz) - sz * 0.5;
  vec2 b = mod(p - sz * 0.5, sz) - sz * 0.5;
  return dot(a, a) < dot(b, b) ? a : b;
}
// Looking down a hole onto the cutter's honeycomb bed: dark, with warm light glowing up through the cells.
vec3 bed(vec2 p, float warm) {
  vec2 g = abs(hexCell(p * 3.2));
  float d = max(dot(g, normalize(vec2(1.0, 1.7320508))), g.x);
  float edge = smoothstep(0.40, 0.48, d);
  vec3 c = vec3(0.035, 0.025, 0.03);
  c += vec3(0.30, 0.21, 0.19) * edge * (0.45 + 0.55 * warm);
  c += vec3(0.95, 0.38, 0.22) * (1.0 - edge) * 0.08 * warm;
  return c;
}
`;

const SHEET_VERT = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SHEET_FRAG = HEX + /* glsl */ `
uniform sampler2D uTex;
uniform vec4 uHoles[7];
uniform vec2 uView;
uniform float uOffY;
varying vec2 vP;
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdTri(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
float shape(vec2 p, vec4 h) {
  vec2 q = (p - h.xy) / h.z;
  float d;
  if (h.w < 0.5) d = length(q) - 1.0;
  else if (h.w < 1.5) d = sdBox(q, vec2(1.0, 0.7), 0.3);
  else if (h.w < 2.5) {
    // A cat's head, of course.
    d = length(q) - 0.85;
    d = min(d, sdTri(q, vec2(-0.82, 0.25), vec2(-0.25, 0.75), vec2(-0.72, 1.25)));
    d = min(d, sdTri(q, vec2(0.82, 0.25), vec2(0.25, 0.75), vec2(0.72, 1.25)));
  } else d = sdBox(q, vec2(1.4, 0.18), 0.18);
  return d * h.z;
}
float ink(float d, float w) { float f = fwidth(d); return 1.0 - smoothstep(w - f, w + f, abs(d)); }
void main() {
  vec2 p = vP;
  // View space: centred on the screen, so marks sit where they read best.
  vec2 v = vec2(p.x, p.y + uOffY);
  vec3 wood = texture2D(uTex, v / 7.0 + vec2(0.13, 0.31)).rgb;
  wood = mix(wood, wood * vec3(1.02, 0.96, 0.9), 0.5);
  // Soft studio light from the top left; darker towards the corners.
  float lit = 0.86 + 0.14 * smoothstep(-1.2, 1.0, v.y / uView.y - v.x / uView.x * 0.4);
  vec3 c = wood * lit;
  // Engraved marks: rulers along the top and bottom of the view, registration crosses in the corners.
  float rule = 0.0;
  for (int k = 0; k < 2; k++) {
    float y0 = (k == 0 ? 1.0 : -1.0) * uView.y * 0.88;
    float dy = (v.y - y0) * (k == 0 ? -1.0 : 1.0);
    float tick = mod(v.x + 50.0, 0.25);
    float big = step(mod(v.x + 50.0 + 0.125, 1.0), 0.25);
    float len = mix(0.08, 0.2, big);
    float inRule = step(abs(v.x), uView.x * 0.82);
    rule = max(rule, (1.0 - smoothstep(0.0, fwidth(v.x) * 1.5, min(tick, 0.25 - tick))) * step(0.0, dy) * step(dy, len) * inRule);
    rule = max(rule, ink(dy, 0.006) * inRule);
  }
  for (int k = 0; k < 4; k++) {
    vec2 cc = vec2((k < 2 ? -1.0 : 1.0) * uView.x * 0.9, (mod(float(k), 2.0) < 0.5 ? -1.0 : 1.0) * uView.y * 0.7);
    vec2 q = v - cc;
    float cr = max(ink(q.x, 0.006) * step(abs(q.y), 0.22), ink(q.y, 0.006) * step(abs(q.x), 0.22));
    rule = max(rule, max(cr, ink(length(q) - 0.12, 0.006)));
  }
  c = mix(c, vec3(0.36, 0.2, 0.11), rule * 0.7);
  // Offcuts from earlier jobs: holes through to the bed, each with a charred rim.
  float hole = 1e5;
  for (int k = 0; k < 7; k++) { if (uHoles[k].z > 0.0) hole = min(hole, shape(v, uHoles[k])); }
  float f = fwidth(hole);
  float scorch = exp(-max(hole, 0.0) * 22.0);
  c = mix(c, c * vec3(0.55, 0.38, 0.28), scorch * 0.8);
  c = mix(c, vec3(0.16, 0.08, 0.04), 1.0 - smoothstep(0.0, 0.012 + f, hole));
  vec3 inside = bed(v + vec2(0.0, 0.06), 0.4) * (0.55 + 0.45 * smoothstep(-0.25, 0.0, hole));
  c = mix(c, inside, 1.0 - smoothstep(-f, f, hole + 0.012));
  gl_FragColor = vec4(c, 1.0);
}
`;

const PIECE_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec2 vP;
void main() { vP = position.xy; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
const PIECE_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform float uHot;
uniform vec2 uAt;
varying vec3 vN; varying vec3 vV; varying vec2 vP;
void main() {
  vec3 N = normalize(vN), V = normalize(-vV);
  float front = smoothstep(0.6, 0.9, abs(N.z));
  vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
  vec3 wood = texture2D(uTex, (vP + uAt) / 7.0 + vec2(0.13, 0.31)).rgb * (0.75 + 0.3 * max(dot(N, L), 0.0));
  vec3 side = mix(vec3(0.17, 0.09, 0.05), vec3(1.0, 0.45, 0.2), uHot * 0.7);
  gl_FragColor = vec4(mix(side, wood, front), 1.0);
}
`;
// The letter's hole: the bed far below, lit warm from underneath, brighter where the pointer is.
const SLOT_VERT = /* glsl */ `
attribute float aLetter;
varying float vL; varying vec2 vP;
void main() { vL = aLetter; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SLOT_FRAG = HEX + /* glsl */ `
uniform float uOpen[${MAX_LETTERS}];
uniform float uWarm[${MAX_LETTERS}];
uniform vec2 uAt[${MAX_LETTERS}];
varying float vL; varying vec2 vP;
void main() {
  int i = int(vL + 0.5);
  float o = uOpen[i];
  if (o <= 0.001) discard;
  vec3 c = bed(vP + uAt[i] + vec2(0.0, 0.05), 0.5 + 0.5 * uWarm[i]);
  gl_FragColor = vec4(c, o);
}
`;
const PART_VERT = /* glsl */ `
attribute float aLife;
attribute float aKind;
uniform float uDpr;
varying float vLife; varying float vKind;
void main() {
  vLife = aLife; vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float s = aKind > 0.5 ? (10.0 + 28.0 * (1.0 - aLife)) : (1.0 + 1.8 * aLife);
  gl_PointSize = s * (38.0 / -mv.z) * uDpr;
  gl_Position = projectionMatrix * mv;
}
`;
const PART_FRAG = /* glsl */ `
varying float vLife; varying float vKind;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vLife <= 0.0) discard;
  if (vKind > 0.5) { gl_FragColor = vec4(vec3(0.42, 0.38, 0.36), (1.0 - d * 2.0) * (1.0 - d * 2.0) * vLife * 0.22); return; }
  gl_FragColor = vec4(mix(vec3(1.0, 0.35, 0.15), vec3(1.0, 0.95, 0.75), vLife), (1.0 - d * 2.0) * vLife);
}
`;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.2, 'rgba(255,170,120,0.85)'); r.addColorStop(1, 'rgba(255,90,70,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

const MORPH = 0.2;
const CUT = 0.45; // part of each letter's morph spent cutting; the rest is the piece knocking loose and falling out
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);

export async function createLaser(ctx) {
  const letters = await getBase();
  const tex = await new TextureLoader().loadAsync('/hero/tex/plywood.webp');
  tex.wrapS = tex.wrapT = MirroredRepeatWrapping;
  const root = new Object3D();
  const lineMats = [];
  const mk = (w, color, op, extra = {}) => { const m = new LineMaterial({ color, linewidth: w, transparent: true, opacity: op, depthWrite: false, ...extra }); m.resolution.copy(ctx.lineRes); lineMats.push(m); return m; };
  const glowTex = glowTexture();

  // The sheet, on a hinge along its bottom edge so it can slam up into place.
  const sheetU = { uTex: { value: tex }, uView: { value: [7, 4] }, uOffY: { value: 0 }, uHoles: { value: Array.from({ length: 7 }, () => new Vector4()) } };
  const sheetMat = new ShaderMaterial({ vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, uniforms: sheetU });
  const sheet = new Mesh(new PlaneGeometry(1, 1), sheetMat);
  sheet.frustumCulled = false;
  sheet.renderOrder = -5;
  const hinge = new Object3D();
  hinge.add(sheet);
  root.add(hinge);
  const cuts = new Object3D();
  root.add(cuts);
  function layout() {
    const { dist, tanV, aspect, gy } = ctx.view;
    const hh = dist * tanV, hw = hh * aspect;
    const hingeY = -gy - hh * 1.6;
    hinge.position.set(0, hingeY, -0.06);
    const W = hw * 4, H = hh * 5;
    sheet.geometry.dispose();
    sheet.geometry = new PlaneGeometry(W, H).translate(0, H / 2, 0);
    sheetU.uView.value = [hw, hh];
    // Sheet space starts at the hinge; view space is centred on the screen (which sits at -gy in headline space).
    sheetU.uOffY.value = hingeY + gy;
    // Offcuts placed around the headline, inside the visible sheet: circles, a plaque, a cat's head, a slot.
    const narrow = aspect < 0.9;
    const spots = narrow
      ? [[-0.62, 0.62, 0.32, 2], [0.6, 0.72, 0.22, 0], [0.5, -0.55, 0.28, 1], [-0.6, -0.5, 0.16, 0], [0.05, 0.8, 0.25, 3], [-0.05, -0.62, 0.14, 0], [0.7, -0.3, 0.12, 0]]
      : [[-0.82, 0.55, 0.34, 2], [0.86, 0.56, 0.2, 0], [0.8, -0.58, 0.3, 1], [-0.86, -0.42, 0.18, 0], [-0.45, -0.72, 0.26, 3], [0.42, 0.78, 0.14, 0], [0.92, 0.05, 0.1, 0]];
    const unit = Math.min(hw, hh);
    spots.forEach(([x, y, r, k], i) => sheetU.uHoles.value[i].set(x * hw, y * hh, r * unit * 0.55, k));
  }

  const slotU = { uOpen: { value: new Array(MAX_LETTERS).fill(1) }, uWarm: { value: new Array(MAX_LETTERS).fill(0) }, uAt: { value: Array.from({ length: MAX_LETTERS }, () => new Vector2()) } };
  const slotMat = new ShaderMaterial({ vertexShader: SLOT_VERT, fragmentShader: SLOT_FRAG, transparent: true, depthWrite: false, uniforms: slotU });
  const pieceMats = [];
  const items = letters.map((l) => {
    slotU.uAt.value[l.index].set(l.pivot[0], l.pivot[1]);
    const seg = [], path = [];
    l.contours(10).forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) { const a = new Vector3(pts[i].x, pts[i].y, 0.01), b = new Vector3(pts[i + 1].x, pts[i + 1].y, 0.01); seg.push(a.x, a.y, a.z, b.x, b.y, b.z); path.push([a, b]); } });
    const geo = new LineSegmentsGeometry().setPositions(seg);
    // The charred edge left by the beam, and the hot line glowing behind the head while it cuts.
    const burnt = new LineSegments2(geo, mk(2.6, 0x2a150b, 1, { dashed: true, gapSize: 1e5, dashSize: 0 }));
    burnt.computeLineDistances();
    const hot = new LineSegments2(geo, mk(3.2, 0xff7a3c, 0, { dashed: true, gapSize: 1e5, dashSize: 0, blending: AdditiveBlending }));
    const ends = geo.attributes.instanceDistanceEnd;
    const total = ends.getX(ends.count - 1);
    const pm = new ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, uniforms: { uTex: { value: tex }, uHot: { value: 1 }, uAt: { value: [l.pivot[0], l.pivot[1]] } } });
    pieceMats.push(pm);
    const pg = new ExtrudeGeometry(l.shapes, { depth: 0.1 * l.size, curveSegments: 6, bevelEnabled: false });
    pg.translate(0, 0, -0.1 * l.size);
    const piece = new Mesh(pg, pm);
    const pieceHolder = new Object3D();
    pieceHolder.add(piece);
    const sg = new ShapeGeometry(l.shapes, 8);
    sg.setAttribute('aLetter', new BufferAttribute(new Float32Array(sg.attributes.position.count).fill(l.index), 1));
    const slot = new Mesh(sg, slotMat);
    slot.position.z = -0.03;
    const beam = new Line2(new LineGeometry().setPositions([0, 0, 0, 0, 1, 0]), mk(2.2, 0xfff1e6, 0.95));
    const beamGlow = new Line2(new LineGeometry().setPositions([0, 0, 0, 0, 1, 0]), mk(9, 0xff6a50, 0.3, { blending: AdditiveBlending }));
    const head = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    head.scale.setScalar(0.55);
    [beam, beamGlow, head].forEach((o) => { o.visible = false; o.frustumCulled = false; o.renderOrder = 15; });
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(slot, burnt, hot, pieceHolder, beam, beamGlow, head);
    cuts.add(holder);
    return { holder, pieceHolder, piece, slot, burnt, hot, total, path, beam, beamGlow, head, letter: l, half: l.half, pivot: l.pivot, spin: Math.sin(l.index * 7.7) };
  });

  // Sparks and smoke from the cutting heads.
  const PARTS = 420;
  const sPos = new Float32Array(PARTS * 3), sVel = new Float32Array(PARTS * 3), sLife = new Float32Array(PARTS), sKind = new Float32Array(PARTS);
  const sGeo = new BufferGeometry();
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3));
  sGeo.setAttribute('aLife', new BufferAttribute(sLife, 1));
  sGeo.setAttribute('aKind', new BufferAttribute(sKind, 1));
  const parts = new Points(sGeo, new ShaderMaterial({ vertexShader: PART_VERT, fragmentShader: PART_FRAG, transparent: true, blending: NormalBlending, depthWrite: false, uniforms: { uDpr: ctx.shared.uDpr } }));
  parts.frustumCulled = false;
  parts.renderOrder = 16;
  cuts.add(parts);
  let sNext = 0;
  const emit = (p, count, kind) => {
    for (let k = 0; k < count; k++) {
      const j = sNext; sNext = (sNext + 1) % PARTS;
      sPos[j * 3] = p.x; sPos[j * 3 + 1] = p.y; sPos[j * 3 + 2] = p.z + 0.02;
      const a = Math.random() * Math.PI * 2, s = kind ? 0.2 + Math.random() * 0.3 : 1.2 + Math.random() * 2.6;
      sVel[j * 3] = Math.cos(a) * s; sVel[j * 3 + 1] = kind ? 0.5 + Math.random() * 0.5 : Math.abs(Math.sin(a)) * s * 0.7 + 0.6; sVel[j * 3 + 2] = Math.random() * (kind ? 0.4 : 2.2);
      sLife[j] = 1; sKind[j] = kind;
    }
  };

  const tmp = new Vector3();
  const headAt = (it, d) => {
    let acc = 0;
    for (const [a, b] of it.path) { const len = a.distanceTo(b); if (acc + len >= d) return tmp.lerpVectors(a, b, (d - acc) / Math.max(len, 1e-6)); acc += len; }
    return tmp.copy(it.path[it.path.length - 1][1]);
  };
  const cutting = new Set();
  const open = slotU.uOpen.value, warm = slotU.uWarm.value;
  let firsts = new Set();
  const bolted = new Set();
  const boltAt = new Vector3();
  function setCut(it, k, now) {
    it.burnt.material.dashSize = k * it.total * 1.001;
    it.hot.material.dashSize = k * it.total * 1.001;
    const on = k > 0 && k < 1;
    [it.beam, it.beamGlow, it.head].forEach((o) => { o.visible = on; });
    if (on) {
      const h = headAt(it, k * it.total);
      it.head.position.copy(h);
      const src = [h.x * 0.5 + 0.3, h.y + 9, h.z + 3];
      it.beam.geometry.setPositions([...src, h.x, h.y, h.z]);
      it.beamGlow.geometry.setPositions([...src, h.x, h.y, h.z]);
      cutting.add(it);
      // The first cut on each word is struck by the storm's last bolt: lightning becomes the beam.
      if (now && firsts.has(it.letter.index) && !bolted.has(it.letter.word) && ctx.bolt) {
        bolted.add(it.letter.word);
        root.updateMatrixWorld();
        ctx.bolt(boltAt.copy(h).add(new Vector3(...it.pivot)).applyMatrix4(root.matrixWorld), now);
      }
    } else cutting.delete(it);
  }
  // The cut piece knocks loose, tips forward and tumbles out of frame, still glowing at the edges.
  function setFall(it, u) {
    const i = it.letter.index;
    it.pieceHolder.visible = u > 0 && u < 1;
    open[i] = clamp01(u * 5);
    if (u <= 0) return;
    const knock = Math.sin(clamp01(u / 0.16) * Math.PI) * 0.1;
    const g = clamp01((u - 0.1) / 0.9);
    it.pieceHolder.position.set(it.spin * 0.6 * g, -7 * g * g, knock + 2.4 * g);
    it.pieceHolder.rotation.set(g * g * 2.4, it.spin * g * 1.2, it.spin * g * 0.8);
    pieceMats[i].uniforms.uHot.value = 1 - g;
  }
  const setHot = (it, k) => { it.hot.material.opacity = k; };

  layout();
  return {
    key: 'laser', name: 'Laser cut', tone: 'dark', bg: 6, root, items, morph: MORPH,
    materials: [parts.material, slotMat, sheetMat, ...pieceMats, ...lineMats],
    // One head per word: its letters are cut one after another, in a shuffled order, once the sheet has landed.
    delays(count, words, rand = Math.random) {
      const out = new Array(count).fill(0);
      firsts = new Set();
      [0, 1, 2].forEach((w) => {
        const idx = [];
        for (let i = 0; i < count; i++) if (words[i] === w) idx.push(i);
        for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
        const start = 0.2 + (w === 1 ? 0.05 : w === 0 ? 0 : 0.025);
        const span = 1 - MORPH - start - 0.02;
        idx.forEach((i, k) => { out[i] = start + (k / Math.max(1, idx.length - 1)) * span; });
        firsts.add(idx[0]);
      });
      return out;
    },
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); layout(); },
    // The storm (and the rain on the lens) clears as soon as the sheet has slammed up in front of it.
    bgT(t, from) { return from === 'chrome' ? Math.min(1, Math.max(0, (t - 0.08) / 0.16)) : null; },
    reset() {
      root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); hinge.rotation.x = 0;
      items.forEach((it) => { setCut(it, 1); setFall(it, 1); setHot(it, 0); it.cooling = false; it.burnt.material.opacity = 1; });
      open.fill(1); warm.fill(0); bolted.clear(); cutting.clear();
    },
    scene(role, t) {
      if (role === 'in') {
        // The sheet slams up out of the storm on its hinge, bounces once, and settles.
        const u = clamp01(t / 0.2);
        const land = clamp01((t - 0.2) / 0.14);
        const bounce = land > 0 && land < 1 ? Math.sin(land * Math.PI * 2) * Math.exp(-land * 4) * 0.06 : 0;
        hinge.rotation.x = -(Math.PI / 2) * (1 - u * u) - bounce;
        root.position.y = land > 0 && land < 1 ? Math.sin(land * 60) * 0.03 * (1 - land) : 0;
        ctx.camFx.shake = land > 0 && land < 1 ? (1 - land) * 0.8 : 0;
      } else {
        // The fall: the sheet rushes up past the camera, and the paper below is already there through the holes.
        const u = clamp01((t - 0.06) / 0.5);
        const g = u * u * u;
        root.position.z = g * ctx.view.dist * 1.08;
        root.position.y = -g * 1.2;
        root.rotation.x = -g * 0.35;
        ctx.camFx.dolly = -0.25 * ease(u);
      }
    },
    tick(t, now, dt) {
      cutting.forEach((it) => {
        tmp.copy(it.head.position).add(new Vector3(...it.pivot));
        emit(tmp, 2, 0);
        if (Math.random() < 0.45) emit(tmp, 1, 1);
      });
      for (let j = 0; j < PARTS; j++) {
        if (sLife[j] <= 0) continue;
        if (sKind[j] < 0.5) sVel[j * 3 + 1] -= 9 * dt;
        sPos[j * 3] += sVel[j * 3] * dt; sPos[j * 3 + 1] += sVel[j * 3 + 1] * dt; sPos[j * 3 + 2] += sVel[j * 3 + 2] * dt;
        sLife[j] -= dt * (sKind[j] > 0.5 ? 0.55 : 1.8);
      }
      sGeo.attributes.position.needsUpdate = true;
      sGeo.attributes.aLife.needsUpdate = true;
      sGeo.attributes.aKind.needsUpdate = true;
      // Hot lines cool to char after each cut.
      items.forEach((it) => { if (it.cooling) { setHot(it, Math.max(0, it.hot.material.opacity - dt * 1.2)); if (it.hot.material.opacity <= 0) it.cooling = false; } });
    },
    // 2D hover: the bed under the hole glows warmer near the pointer, and the swell passes through as light.
    hover(it, near, dx, dy, mo) { warm[it.letter.index] = Math.max(near, 0.25 * Math.max(0, mo.lift)); },
    morphIn(i, m, now) {
      const it = items[i];
      const k = clamp01(m / CUT);
      setCut(it, k, now);
      if (k > 0 && k < 1) { setHot(it, 1); it.cooling = false; } else if (k >= 1 && !it.cooling && it.hot.material.opacity > 0.99) it.cooling = true;
      if (k <= 0) setHot(it, 0);
      setFall(it, clamp01((m - CUT) / (1 - CUT)));
      it.pieceHolder.visible = m < 1 && (m <= CUT ? m > 0.01 : true);
      if (m <= CUT) { it.pieceHolder.position.set(0, 0, 0); it.pieceHolder.rotation.set(0, 0, 0); pieceMats[i].uniforms.uHot.value = 1; open[i] = 0; }
    },
    // Leaving: the holes stay open; the whole sheet falls away (see scene).
    morphOut(i) {
      const it = items[i];
      setCut(it, 1);
      it.pieceHolder.visible = false;
      open[i] = 1;
    },
  };
}
