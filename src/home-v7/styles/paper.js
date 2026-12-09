// Paper: "Interactive" and "at scale" are layered paper-cut letters (ink navy over pastel blue over white); on hover
// the layers lift apart. Each letter of "experiences" is folded paper: every stroke is creased along its spine into
// faceted ridges, and the fold travels across the letter as it forms. Behind and around them, a grid of origami
// squares folds and unfolds in slow waves, the flaps sweeping over the letters as they fold.
// Arrives as the laser sheet falls away (the squares jolt from the impact); leaves by every square flipping over,
// wave by wave, to show a blueprint on its back.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, Float32BufferAttribute, DoubleSide, BufferGeometry, BufferAttribute, Vector3, TextureLoader, MirroredRepeatWrapping } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { COMMON } from '../shaders.js';
import { getBase, MAX_LETTERS } from '../text.js';

const VERT = /* glsl */ `
attribute float aLetter;
attribute float aRidge;
uniform float uCrease[${MAX_LETTERS}];
uniform float uHalfW[${MAX_LETTERS}];
uniform float uSize[${MAX_LETTERS}];
varying vec3 vV;
varying vec3 vP;
varying float vL;
void main() {
  int li = int(aLetter + 0.5);
  vec3 p = position;
  // The crease travels across the letter from left to right.
  float sweep = clamp(uCrease[li] * 1.6 - (p.x / max(uHalfW[li], 0.01) * 0.5 + 0.5) * 0.6, 0.0, 1.0);
  float k = sweep * sweep * (3.0 - 2.0 * sweep);
  p.z += aRidge * 0.16 * uSize[li] * k;
  vP = p;
  vL = aLetter;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = COMMON + /* glsl */ `
uniform vec3 uColor;
uniform float uFlatLit;
uniform float uFade[${MAX_LETTERS}];
uniform float uHalf[${MAX_LETTERS}];
varying vec3 vV;
varying vec3 vP;
varying float vL;
void main() {
  int li = int(vL + 0.5);
  float scan = (vP.y / max(uHalf[li], 0.01)) * 0.5 + 0.5;
  float fade = uFade[li];
  float edge = scan - (1.0 - fade * 1.25);
  if (fade > 0.0 && edge > 0.0) discard;
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  vec3 V = normalize(-vV);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(vec3(-0.5, 0.75, 0.45));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  vec3 c = uColor * mix(0.58 + 0.5 * diff, 0.86 + 0.22 * diff, uFlatLit);
  c *= 0.96 + 0.06 * noise(vec3(gl_FragCoord.xy / uDpr * 0.3, 9.0));
  c = mix(c, vec3(0.7, 0.9, 1.0), (1.0 - smoothstep(0.0, 0.05, -edge)) * step(0.001, fade));
  gl_FragColor = vec4(c, 1.0);
}
`;
const SHADOW_FRAG = /* glsl */ `
uniform float uOpacity;
void main() { gl_FragColor = vec4(0.32, 0.2, 0.13, uOpacity * 1.6); }
`;
// The origami squares: one merged mesh, rebuilt each frame on the CPU (a few thousand vertices).
const TILE_VERT = /* glsl */ `
attribute vec2 aUv;
attribute vec3 aColor;
varying vec3 vV; varying vec2 vUv; varying vec3 vCol; varying vec2 vW;
void main() { vUv = aUv; vCol = aColor; vW = position.xy; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }
`;
const TILE_FRAG = COMMON + /* glsl */ `
uniform sampler2D uTex; uniform float uBlue; uniform float uOpacity;
varying vec3 vV; varying vec2 vUv; varying vec3 vCol; varying vec2 vW;
void main() {
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  if (dot(N, -vV) < 0.0) N = -N;
  vec3 L = normalize(vec3(-0.45, 0.7, 0.55));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  float fibre = texture2D(uTex, vW / 3.2 + vec2(0.3, 0.1)).r;
  float d1 = abs(vUv.x - vUv.y), d2 = abs(vUv.x + vUv.y);
  float cw = fwidth(vUv.x) * 1.4;
  float crease = 1.0 - smoothstep(0.0, cw, min(d1, d2));
  float rim = 1.0 - smoothstep(0.0, cw * 1.2, 1.0 - max(abs(vUv.x), abs(vUv.y)));
  vec3 c;
  if (gl_FrontFacing) {
    c = vCol * (0.8 + 0.3 * diff) * (0.9 + 0.12 * fibre);
    c *= 1.0 - 0.07 * crease - 0.12 * rim;
  } else {
    // The back: plain white paper, or, as the scene leaves, a blueprint with its fold lines drawn in white.
    vec3 white = vec3(0.99, 0.98, 0.96) * (0.8 + 0.3 * diff) * (0.9 + 0.12 * fibre);
    vec3 bp = vec3(0.043, 0.20, 0.36) * (0.85 + 0.2 * diff);
    bp = mix(bp, vec3(0.78, 0.92, 1.0), max(crease * 0.55, rim * 0.7));
    c = mix(white * (1.0 - 0.06 * crease), bp, uBlue);
  }
  gl_FragColor = vec4(c, uOpacity);
}
`;
const PASTELS = [[0.97, 0.81, 0.8], [0.78, 0.9, 0.84], [0.79, 0.87, 0.95], [0.98, 0.92, 0.73], [0.87, 0.83, 0.95], [0.98, 0.86, 0.76]];
const CREAM = [0.985, 0.975, 0.95];

// Fold one square (half-size 1) into `out`: fold 1 lifts the D half over the A-C diagonal; fold 2 lifts the A half
// over the O-B line. Corners A(-1,-1) B(1,-1) C(1,1) D(-1,1), centre O.
const CORNERS = { A: [-1, -1], B: [1, -1], C: [1, 1], D: [-1, 1], O: [0, 0] };
const TRIS = [['A', 'B', 'O', 0], ['B', 'C', 'O', 0], ['C', 'D', 'O', 1], ['D', 'A', 'O', 3]];
const AX1 = new Vector3(1, 1, 0).normalize(), AX2 = new Vector3(1, -1, 0).normalize();

// Height of each point above the paper: its distance in from the edge, capped, so every stroke gets a ridge on its spine.
function ridgeGeometry(l, coarse) {
  let geo = new ShapeGeometry(l.shapes, 3).toNonIndexed();
  geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
  geo = new TessellateModifier((coarse ? 0.1 : 0.075) * l.size, 6).modify(geo);
  const segs = [];
  l.contours(6).forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y]); });
  const pos = geo.attributes.position;
  const n = pos.count;
  const ridge = new Float32Array(n);
  const cap = 0.07 * l.size;
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), y = pos.getY(v);
    let best = Infinity;
    for (const [ax, ay, bx, by] of segs) {
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const ex = ax + dx * t - x, ey = ay + dy * t - y;
      best = Math.min(best, ex * ex + ey * ey);
    }
    ridge[v] = Math.min(1, Math.sqrt(best) / cap);
  }
  geo.setAttribute('aRidge', new Float32BufferAttribute(ridge, 1));
  geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(n).fill(l.index), 1));
  return geo;
}
function flatGeometry(l) {
  const geo = new ShapeGeometry(l.shapes, 8).toNonIndexed();
  const n = geo.attributes.position.count;
  geo.setAttribute('aRidge', new Float32BufferAttribute(new Float32Array(n), 1));
  geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(n).fill(l.index), 1));
  return geo;
}

export async function createPaper(ctx) {
  const letters = await getBase();
  const shared = {
    uCrease: { value: new Array(MAX_LETTERS).fill(1) }, uFade: { value: new Array(MAX_LETTERS).fill(0) },
    uHalf: { value: new Array(MAX_LETTERS).fill(1) }, uHalfW: { value: new Array(MAX_LETTERS).fill(1) }, uSize: { value: new Array(MAX_LETTERS).fill(1) },
  };
  const mat = (color, flat) => new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide, uniforms: { ...ctx.shared, ...shared, uColor: { value: color }, uFlatLit: { value: flat } } });
  const white = mat([1.0, 0.995, 0.985], 1);
  const sky = mat([0.6, 0.79, 0.88], 1);
  const navy = mat([0.15, 0.2, 0.4], 1);
  const coral = mat([0.95, 0.47, 0.47], 0);
  const shadowMat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false, uniforms: { ...shared, uOpacity: { value: 0.22 } } });
  const root = new Object3D();
  const crease = shared.uCrease.value, fade = shared.uFade.value;
  const items = [];
  for (const l of letters) {
    if (l.index % 5 === 4) await new Promise((r) => setTimeout(r, 0));
    shared.uHalf.value[l.index] = l.half;
    shared.uHalfW.value[l.index] = l.halfW;
    shared.uSize.value[l.index] = l.size;
    const hero = l.word === 1;
    const geo = hero ? ridgeGeometry(l, ctx.coarse) : flatGeometry(l);
    const mesh = new Mesh(geo, hero ? coral : navy);
    // Layered paper-cut: the navy face sits on a pastel blue layer on a white layer, each slightly offset.
    const layers = hero ? [] : [new Mesh(geo, sky), new Mesh(geo, white)];
    const sm = new ShaderMaterial({ vertexShader: VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false, uniforms: { ...shared, uOpacity: { value: 0.22 } } });
    const shadow = new Mesh(geo, sm);
    shadow.position.set(0.04, -0.06, -0.05);
    const card = new Object3D();
    card.add(shadow, ...layers.slice().reverse(), mesh);
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(card);
    root.add(holder);
    items.push({ holder, card, shadow, layers, mesh, hero, letter: l, half: l.half, pivot: l.pivot, lift: 0 });
  }

  // The grid of origami squares, just behind the letters so their flaps can fold over them.
  const tex = await new TextureLoader().loadAsync('/hero/tex/paper.webp');
  tex.wrapS = tex.wrapT = MirroredRepeatWrapping;
  const tileU = { uTex: { value: tex }, uBlue: { value: 0 }, uOpacity: { value: 1 } };
  const tileMat = new ShaderMaterial({ vertexShader: TILE_VERT, fragmentShader: TILE_FRAG, side: DoubleSide, transparent: true, uniforms: { ...ctx.shared, ...tileU } });
  const tileGeo = new BufferGeometry();
  const tiles = new Mesh(tileGeo, tileMat);
  tiles.frustumCulled = false;
  tiles.position.z = -0.7;
  root.add(tiles);
  let grid = [];
  let tPos = new Float32Array(0);
  function layoutTiles() {
    const { dist, tanV, aspect, gy } = ctx.view;
    const hh = (dist + 0.7) * tanV, hw = hh * aspect;
    const size = aspect < 0.9 ? hw / 2.4 : hh / 3.1;
    const cols = Math.ceil((hw * 2.3) / size) | 1, rows = Math.ceil((hh * 2.3) / size) | 1;
    const half = size * 0.47;
    grid = [];
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * size, y = (r - (rows - 1) / 2) * size - gy;
      const pastel = rnd() < 0.42;
      grid.push({ x, y, half, color: pastel ? PASTELS[Math.floor(rnd() * PASTELS.length)] : CREAM, phase: rnd(), spin: rnd() < 0.5 ? 1 : -1, rot: Math.floor(rnd() * 4) * Math.PI / 2, nx: x / hw, ny: (y + gy) / hh });
    }
    const n = grid.length * 12;
    tPos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    let k = 0;
    grid.forEach((g) => TRIS.forEach((tri) => tri.slice(0, 3).forEach((name) => {
      const [u, v] = CORNERS[name];
      uv[k * 2] = u; uv[k * 2 + 1] = v;
      col[k * 3] = g.color[0]; col[k * 3 + 1] = g.color[1]; col[k * 3 + 2] = g.color[2];
      k++;
    })));
    tileGeo.setAttribute('position', new BufferAttribute(tPos, 3));
    tileGeo.setAttribute('aUv', new BufferAttribute(uv, 2));
    tileGeo.setAttribute('aColor', new BufferAttribute(col, 3));
  }
  // What the scene asks of the squares this frame: a jolt from the falling sheet, a flip-over wave.
  const fx = { impact: -1, flip: -1 };
  const v = new Vector3();
  const easeS = (t) => t * t * (3 - 2 * t);
  function stepTiles(time) {
    let k = 0;
    for (const g of grid) {
      // Folding waves roll diagonally across the grid: each square folds into a triangle, again into a smaller
      // one, holds, and opens out.
      const cyc = (((time / 9 - g.nx * 0.28 - g.ny * 0.2 + g.phase * 0.25) % 1) + 1) % 1;
      const seg = (a, b) => easeS(Math.min(1, Math.max(0, (cyc - a) / (b - a))));
      let f1 = seg(0.0, 0.2) - seg(0.62, 0.8);
      let f2 = seg(0.24, 0.4) - seg(0.5, 0.6);
      let lift = 0, flip = 0;
      if (fx.impact >= 0) {
        const d = Math.hypot(g.nx, g.ny * 0.8);
        const u = Math.min(1, Math.max(0, (fx.impact - d * 0.45) / 0.35));
        const kick = Math.sin(Math.PI * u) * (1 - u * 0.5);
        lift = kick * 0.5;
        f1 = Math.max(f1, kick * 0.55);
      }
      if (fx.flip >= 0) {
        const w = (g.nx + 1) * 0.3 + (1 - g.ny) * 0.2;
        const u = Math.min(1, Math.max(0, (fx.flip - w * 0.55) / 0.3));
        flip = easeS(u);
        lift = Math.max(lift, Math.sin(Math.PI * u) * 0.6);
        f1 *= 1 - u; f2 *= 1 - u;
      }
      const cr = Math.cos(g.rot), sr = Math.sin(g.rot);
      const cf = Math.cos(flip * Math.PI), sf = Math.sin(flip * Math.PI);
      for (const [a, b, c, grp] of TRIS) {
        for (const name of [a, b, c]) {
          const [cx, cy] = CORNERS[name];
          v.set(cx, cy, 0);
          if (grp & 1) { v.applyAxisAngle(AX1, f1 * Math.PI * 0.985 * g.spin); v.z += 0.004 * f1; }
          if ((grp === 0 && a === 'A') || grp === 3) { v.applyAxisAngle(AX2, -f2 * Math.PI * 0.985 * g.spin); v.z += 0.008 * f2; }
          let x = v.x * g.half, y = v.y * g.half, z = Math.abs(v.z) * g.half + lift;
          const rx = x * cr - y * sr, ry = x * sr + y * cr;
          // The flip turns each square over about its vertical axis.
          tPos[k++] = g.x + rx * cf + z * sf; tPos[k++] = g.y + ry; tPos[k++] = z * cf - rx * sf;
        }
      }
    }
    tileGeo.attributes.position.needsUpdate = true;
  }
  layoutTiles();

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const back = (t) => { const k = 1.6; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
  const place = (it, rise, lift) => {
    const sp = 1 + lift * 1.6;
    it.layers.forEach((m, k) => { m.position.set(0.026 * (k + 1) * sp, -0.03 * (k + 1) * sp, -0.012 * (k + 1)); });
    it.card.position.z = -0.45 * (1 - rise) + 0.12 * lift;
    it.card.scale.setScalar(0.94 + 0.06 * rise);
    it.shadow.material.uniforms.uOpacity.value = 0.22 * Math.max(0, rise) * (1 + lift * 0.6);
    it.shadow.position.set((it.hero ? 0.04 : 0.1) + 0.08 * lift, (it.hero ? -0.06 : -0.12) - 0.1 * lift, -0.05 - 0.1 * lift);
  };
  return {
    key: 'paper', name: 'Paper', tone: 'dark', bg: 4, root, items, materials: [white, sky, navy, coral, shadowMat, tileMat], twistWord: 0,
    reset() { items.forEach((it) => { crease[it.letter.index] = 1; fade[it.letter.index] = 0; it.card.visible = true; it.busy = false; place(it, 1, it.lift); }); fx.impact = -1; fx.flip = -1; tileU.uBlue.value = 0; tileU.uOpacity.value = 1; tiles.visible = true; },
    resize() { layoutTiles(); },
    // The letters arrive together just as the laser sheet has rushed past, so the headline never reads with gaps.
    delays(count, words, rand = Math.random) { return Array.from({ length: count }, (_, i) => (words[i] === 1 ? 0.27 : 0.22) + rand() * 0.16); },
    tick(t) { if (root.visible) stepTiles(t); },
    scene(role, t) {
      if (role === 'in') { fx.impact = t < 0.2 ? -1 : (t - 0.2) / 0.55; fx.flip = -1; }
      else {
        // Every square turns over, wave by wave, to a blueprint on its back; then the grid gives way to the drawing.
        fx.impact = -1;
        fx.flip = t / 0.7;
        tileU.uBlue.value = 1;
        tileU.uOpacity.value = 1 - clamp01((t - 0.62) / 0.25);
        tiles.visible = t < 0.9;
      }
    },
    // 2D hover: the paper is picked up a little, turning slightly, its shadow growing.
    hover(it, near, dx, dy, mo) {
      it.lift += (near - it.lift) * 0.2;
      it.holder.position.z = it.pivot[2] + mo.lift * 0.04;
      it.holder.rotation.set(mo.twist, 0, -dx * it.lift * 0.25);
      if (!it.busy) place(it, 1, it.lift);
    },
    // Rise up through the slot; then (for "experiences") the creases fold the letter into ridges.
    morphIn(i, m) {
      const it = items[i];
      fade[i] = 0;
      it.card.visible = m > 0.15;
      it.busy = m < 1;
      place(it, back(clamp01((m - 0.15) / 0.4)), it.lift);
      crease[i] = it.hero ? clamp01((m - 0.45) / 0.5) : 1;
    },
    // Flatten, then dissolve into the drawing.
    morphOut(i, m) {
      const it = items[i];
      it.busy = m > 0;
      if (it.hero) crease[i] = 1 - clamp01(m / 0.35);
      place(it, 1, 0);
      it.shadow.material.uniforms.uOpacity.value = 0.22 * (1 - clamp01(m / 0.3));
      fade[i] = clamp01((m - 0.3) / 0.6);
      it.card.visible = m < 0.95;
    },
  };
}
