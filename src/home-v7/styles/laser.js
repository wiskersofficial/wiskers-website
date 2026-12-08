// Laser cut: three cutting heads, one per word, move through the letters in a scattered order. Each head traces
// a letter with a beam and sparks; the cut piece then knocks loose, tips forward and tumbles out of the sheet,
// leaving the letter as negative space: a deep slot with an ember-lit edge and warm light inside.
// Leaves by letting the paper letters rise up through the slots.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, ExtrudeGeometry, Vector3, Points, BufferGeometry, BufferAttribute, AdditiveBlending, Sprite, SpriteMaterial, CanvasTexture } from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { getBase, MAX_LETTERS } from '../text.js';

const PIECE_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
const PIECE_FRAG = /* glsl */ `
uniform float uHot;
varying vec3 vN; varying vec3 vV;
void main() {
  vec3 N = normalize(vN), V = normalize(-vV);
  float front = smoothstep(0.6, 0.9, abs(N.z));
  vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
  vec3 c = vec3(0.11, 0.07, 0.09) + vec3(0.45, 0.3, 0.33) * pow(max(dot(reflect(-L, N), V), 0.0), 16.0);
  c = mix(c, vec3(1.0, 0.42, 0.25) * (0.5 + 0.8 * uHot), 1.0 - front);
  gl_FragColor = vec4(c, 1.0);
}
`;
// The slot: near-black depth, warm light rising from inside, brighter where the pointer is.
const SLOT_VERT = /* glsl */ `
attribute float aLetter;
uniform float uHalf[${MAX_LETTERS}];
varying float vY; varying float vL;
void main() { vL = aLetter; vY = position.y / max(uHalf[int(aLetter + 0.5)], 0.01) * 0.5 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SLOT_FRAG = /* glsl */ `
uniform float uOpen[${MAX_LETTERS}];
uniform float uWarm[${MAX_LETTERS}];
varying float vY; varying float vL;
void main() {
  int i = int(vL + 0.5);
  float o = uOpen[i];
  if (o <= 0.001) discard;
  vec3 deep = vec3(0.018, 0.01, 0.014);
  vec3 warm = mix(vec3(0.85, 0.28, 0.2), vec3(1.0, 0.62, 0.35), vY);
  vec3 c = mix(deep, warm, (0.22 + 0.5 * uWarm[i]) * pow(1.0 - vY, 2.0));
  gl_FragColor = vec4(c, o);
}
`;
const SPARK_VERT = /* glsl */ `
attribute float aLife;
uniform float uDpr;
varying float vLife;
void main() { vLife = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (1.0 + 2.2 * aLife) * (38.0 / -mv.z) * uDpr; gl_Position = projectionMatrix * mv; }
`;
const SPARK_FRAG = /* glsl */ `
varying float vLife;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vLife <= 0.0) discard;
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
const CUT = 0.42; // part of each letter's morph spent cutting; the rest is the piece falling out

export async function createLaser(ctx) {
  const letters = await getBase();
  const root = new Object3D();
  const lineMats = [];
  const mk = (w, color, op, extra = {}) => { const m = new LineMaterial({ color, linewidth: w, transparent: true, opacity: op, depthWrite: false, ...extra }); m.resolution.copy(ctx.lineRes); lineMats.push(m); return m; };
  const glowTex = glowTexture();
  const slotU = { uOpen: { value: new Array(MAX_LETTERS).fill(1) }, uWarm: { value: new Array(MAX_LETTERS).fill(0) }, uHalf: { value: new Array(MAX_LETTERS).fill(1) } };
  const slotMat = new ShaderMaterial({ vertexShader: SLOT_VERT, fragmentShader: SLOT_FRAG, transparent: true, depthWrite: false, uniforms: slotU });
  const pieceMats = [];
  const items = letters.map((l) => {
    slotU.uHalf.value[l.index] = l.half;
    const seg = [], path = [];
    l.contours(10).forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) { const a = new Vector3(pts[i].x, pts[i].y, 0.01), b = new Vector3(pts[i + 1].x, pts[i + 1].y, 0.01); seg.push(a.x, a.y, a.z, b.x, b.y, b.z); path.push([a, b]); } });
    const kerf = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), mk(1.6, 0xffb08a, 1, { dashed: true, gapSize: 1e5, dashSize: 0 }));
    kerf.computeLineDistances();
    const ends = kerf.geometry.attributes.instanceDistanceEnd;
    const total = ends.getX(ends.count - 1);
    const rim = new LineSegments2(kerf.geometry, mk(5, 0xff5a3c, 0, { blending: AdditiveBlending }));
    const pm = new ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, uniforms: { uHot: { value: 1 } } });
    pieceMats.push(pm);
    const pg = new ExtrudeGeometry(l.shapes, { depth: 0.08 * l.size, curveSegments: 6, bevelEnabled: false });
    pg.translate(0, 0, -0.04 * l.size);
    const piece = new Mesh(pg, pm);
    const pieceHolder = new Object3D();
    pieceHolder.add(piece);
    const sg = new ShapeGeometry(l.shapes, 8);
    const n = sg.attributes.position.count;
    sg.setAttribute('aLetter', new BufferAttribute(new Float32Array(n).fill(l.index), 1));
    const slot = new Mesh(sg, slotMat);
    slot.position.z = -0.02;
    const beam = new Line2(new LineGeometry().setPositions([0, 0, 0, 0, 1, 0]), mk(2.4, 0xfff1e6, 0.95));
    const beamGlow = new Line2(new LineGeometry().setPositions([0, 0, 0, 0, 1, 0]), mk(9, 0xff6a50, 0.35, { blending: AdditiveBlending }));
    const head = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    head.scale.setScalar(0.6);
    [beam, beamGlow, head].forEach((o) => { o.visible = false; o.frustumCulled = false; o.renderOrder = 15; });
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(slot, rim, kerf, pieceHolder, beam, beamGlow, head);
    root.add(holder);
    return { holder, pieceHolder, piece, slot, kerf, rim, total, path, beam, beamGlow, head, letter: l, half: l.half, pivot: l.pivot, spin: Math.sin(l.index * 7.7) };
  });

  // Sparks from the cutting heads.
  const SPARKS = 360;
  const sPos = new Float32Array(SPARKS * 3), sVel = new Float32Array(SPARKS * 3), sLife = new Float32Array(SPARKS);
  const sGeo = new BufferGeometry();
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3));
  sGeo.setAttribute('aLife', new BufferAttribute(sLife, 1));
  const sparks = new Points(sGeo, new ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false, uniforms: { uDpr: ctx.shared.uDpr } }));
  sparks.frustumCulled = false;
  sparks.renderOrder = 16;
  root.add(sparks);
  let sNext = 0;
  const emit = (p, count) => {
    for (let k = 0; k < count; k++) {
      const j = sNext; sNext = (sNext + 1) % SPARKS;
      sPos[j * 3] = p.x; sPos[j * 3 + 1] = p.y; sPos[j * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, s = 1.2 + Math.random() * 3.2;
      sVel[j * 3] = Math.cos(a) * s; sVel[j * 3 + 1] = Math.abs(Math.sin(a)) * s * 0.7 + 0.6; sVel[j * 3 + 2] = Math.random() * 2.5;
      sLife[j] = 1;
    }
  };

  const tmp = new Vector3();
  const headAt = (it, d) => {
    let acc = 0;
    for (const [a, b] of it.path) { const len = a.distanceTo(b); if (acc + len >= d) return tmp.lerpVectors(a, b, (d - acc) / Math.max(len, 1e-6)); acc += len; }
    return tmp.copy(it.path[it.path.length - 1][1]);
  };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const cutting = new Set();
  const open = slotU.uOpen.value, warm = slotU.uWarm.value;
  function setCut(it, k) {
    it.kerf.material.dashSize = k * it.total * 1.001;
    const on = k > 0 && k < 1;
    [it.beam, it.beamGlow, it.head].forEach((o) => { o.visible = on; });
    if (on) {
      const h = headAt(it, k * it.total);
      it.head.position.copy(h);
      const src = [h.x * 0.6 + 0.4, h.y + 8, h.z + 3];
      it.beam.geometry.setPositions([...src, h.x, h.y, h.z]);
      it.beamGlow.geometry.setPositions([...src, h.x, h.y, h.z]);
      cutting.add(it);
    } else cutting.delete(it);
  }
  // The cut piece knocks loose, tips forward and tumbles out of frame.
  function setFall(it, u) {
    const i = it.letter.index;
    it.pieceHolder.visible = u > 0 && u < 1;
    open[i] = clamp01(u * 4);
    if (u <= 0) return;
    const knock = Math.sin(clamp01(u / 0.18) * Math.PI) * 0.12;
    const g = clamp01((u - 0.12) / 0.88);
    it.pieceHolder.position.set(it.spin * 0.6 * g, -7 * g * g, knock + 2.2 * g);
    it.pieceHolder.rotation.set(g * g * 2.4, it.spin * g * 1.2, it.spin * g * 0.8);
    pieceMats[i].uniforms.uHot.value = 1 - g;
  }

  return {
    key: 'laser', name: 'Laser cut', tone: 'light', bg: 6, root, items, morph: MORPH,
    materials: [sparks.material, slotMat, ...pieceMats, ...lineMats],
    // One head per word: its letters are cut one after another, in a shuffled order.
    delays(count, words, rand = Math.random) {
      const out = new Array(count).fill(0);
      [0, 1, 2].forEach((w) => {
        const idx = [];
        for (let i = 0; i < count; i++) if (words[i] === w) idx.push(i);
        for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
        const start = w === 1 ? 0.06 : w === 0 ? 0 : 0.03;
        const span = 1 - MORPH - start - 0.02;
        idx.forEach((i, k) => { out[i] = start + (k / Math.max(1, idx.length - 1)) * span; });
      });
      return out;
    },
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); },
    reset() { items.forEach((it) => { setCut(it, 1); setFall(it, 1); it.kerf.material.opacity = 0.75; it.rim.material.opacity = 0.35; }); open.fill(1); warm.fill(0); },
    tick(t, now, dt) {
      cutting.forEach((it) => { tmp.copy(it.head.position).add(new Vector3(...it.pivot)); emit(tmp, 4); });
      for (let j = 0; j < SPARKS; j++) {
        if (sLife[j] <= 0) continue;
        sVel[j * 3 + 1] -= 9 * dt;
        sPos[j * 3] += sVel[j * 3] * dt; sPos[j * 3 + 1] += sVel[j * 3 + 1] * dt; sPos[j * 3 + 2] += sVel[j * 3 + 2] * dt;
        sLife[j] -= dt * 1.7;
      }
      sGeo.attributes.position.needsUpdate = true;
      sGeo.attributes.aLife.needsUpdate = true;
    },
    poke(it, u) {
      if (u < 0) { if (it.retrace) { it.retrace = false; setCut(it, 1); it.rim.material.opacity = 0.35; } return; }
      it.retrace = true;
      setCut(it, u < 0.999 ? u : 1);
      it.kerf.material.dashSize = it.total * 1.001;
      it.rim.material.opacity = 0.35 + 0.5 * Math.sin(Math.PI * u);
    },
    // 2D hover: the slot under the pointer glows warmer and its edge brightens.
    hover(it, near) { warm[it.letter.index] = near; it.rim.material.opacity = 0.35 + near * 0.5; },
    morphIn(i, m) {
      const it = items[i];
      setCut(it, clamp01(m / CUT));
      setFall(it, clamp01((m - CUT) / (1 - CUT)));
      it.pieceHolder.visible = m < 1 && (m <= CUT ? m > 0.02 : true);
      if (m <= CUT) { it.pieceHolder.position.set(0, 0, 0); it.pieceHolder.rotation.set(0, 0, 0); open[i] = 0; }
      it.kerf.material.opacity = 1 - 0.25 * clamp01((m - CUT) / 0.3);
      it.rim.material.opacity = 0.35 * clamp01((m - CUT) / 0.3);
    },
    // Leaving: the slot fills as the paper letter rises through it.
    morphOut(i, m) {
      const it = items[i];
      setCut(it, 1);
      it.pieceHolder.visible = false;
      open[i] = 1 - clamp01((m - 0.2) / 0.5);
      it.kerf.material.opacity = 0.75 * (1 - clamp01(m / 0.6));
      it.rim.material.opacity = 0.35 * (1 - clamp01(m / 0.5));
    },
  };
}
