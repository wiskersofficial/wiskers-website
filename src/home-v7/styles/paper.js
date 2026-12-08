// Paper: "Interactive" and "at scale" are layered paper-cut letters (ink navy over pastel blue over white); on hover
// the layers lift apart. Each letter of "experiences" is folded paper: every stroke is creased along its spine into
// faceted ridges, and the fold travels across the letter as it forms. Behind, pastel sheets keep folding into triangles.
// Arrives by rising up through the laser-cut slots; leaves by flattening and dissolving into the blueprint.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, Float32BufferAttribute, DoubleSide, BufferGeometry, BufferAttribute, Vector3 } from 'three';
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
const SHEET_VERT = 'varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }';
const SHEET_FRAG = COMMON + /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying vec3 vV;
void main() {
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  bool back = dot(N, -vV) < 0.0;
  if (back) N = -N;
  float d = clamp(dot(N, normalize(vec3(-0.4, 0.75, 0.55))), 0.0, 1.0);
  vec3 c = uColor * (back ? 0.9 : 1.0) * (0.7 + 0.36 * d);
  c *= 0.96 + 0.06 * noise(vec3(gl_FragCoord.xy / uDpr * 0.35, 4.0));
  gl_FragColor = vec4(c, uOpacity);
}
`;

// A square sheet in four triangles (cut by its diagonals). It folds along one diagonal into a triangle,
// folds again into a smaller triangle, holds, and opens out, over and over.
function foldingSheet(color, phase, uniforms) {
  const A = new Vector3(-1, -1, 0), B = new Vector3(1, -1, 0), C = new Vector3(1, 1, 0), D = new Vector3(-1, 1, 0), O = new Vector3(0, 0, 0);
  const tris = [[A, B, O, 0], [B, C, O, 0], [C, D, O, 1], [D, A, O, 3]];
  const geo = new BufferGeometry();
  const pos = new Float32Array(12 * 3);
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  const mat = new ShaderMaterial({ vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, side: DoubleSide, transparent: true, uniforms: { ...uniforms, uColor: { value: color }, uOpacity: { value: 1 } } });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  const ax1 = new Vector3(1, 1, 0).normalize(), ax2 = new Vector3(1, -1, 0).normalize();
  const v = new Vector3();
  const ease = (t) => t * t * (3 - 2 * t);
  mesh.userData.update = (t) => {
    const cyc = ((t + phase) % 10) / 10;
    const f1 = cyc < 0.2 ? ease(cyc / 0.2) : cyc < 0.7 ? 1 : cyc < 0.85 ? 1 - ease((cyc - 0.7) / 0.15) : 0;
    const f2 = cyc < 0.25 ? 0 : cyc < 0.45 ? ease((cyc - 0.25) / 0.2) : cyc < 0.65 ? 1 : cyc < 0.78 ? 1 - ease((cyc - 0.65) / 0.13) : 0;
    let k = 0;
    tris.forEach(([a, b, c, g]) => {
      [a, b, c].forEach((p) => {
        v.copy(p);
        // Fold 1 lifts the D half over the A-C diagonal; fold 2 lifts the A half over the O-B line.
        if (g & 1) { v.applyAxisAngle(ax1, f1 * Math.PI * 0.985); v.z += 0.004 * f1; }
        if (g === 0 && a === A || g === 3) { v.applyAxisAngle(ax2, -f2 * Math.PI * 0.985); v.z += 0.008 * f2; }
        pos[k++] = v.x; pos[k++] = v.y; pos[k++] = v.z;
      });
    });
    geo.attributes.position.needsUpdate = true;
  };
  return mesh;
}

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

  // Pastel sheets folding and unfolding behind the headline, in the background pass.
  const backdrop = new Object3D();
  const sheetU = { uDpr: ctx.shared.uDpr };
  const sheets = [
    [[0.97, 0.8, 0.8], -5.4, 1.5, -5, 1.0, 0.0], [[0.78, 0.9, 0.84], 5.3, -1.4, -5.5, 1.1, 3.3], [[0.78, 0.86, 0.95], 4.2, 2.1, -7, 0.9, 6.1],
    [[0.98, 0.92, 0.72], -4.0, -2.0, -5, 0.85, 1.7], [[0.86, 0.82, 0.95], 0.4, 2.6, -7.5, 0.8, 8.2], [[0.99, 0.98, 0.95], -7.4, -0.2, -8, 1.2, 4.6],
  ].map(([c, x, y, z, sc, ph], i) => {
    const m = foldingSheet(c, ph, sheetU);
    m.position.set(x, y, z); m.scale.setScalar(sc); m.renderOrder = 5;
    m.userData.base = [x, y, z]; m.userData.phase = i * 1.9;
    backdrop.add(m);
    return m;
  });
  ctx.bgScene.add(backdrop);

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
    key: 'paper', name: 'Paper', tone: 'dark', bg: 4, root, items, materials: [white, sky, navy, coral, shadowMat, ...sheets.map((p) => p.material)],
    reset() { items.forEach((it) => { crease[it.letter.index] = 1; fade[it.letter.index] = 0; it.card.visible = true; it.busy = false; place(it, 1, it.lift); }); },
    setBackdrop(a) { backdrop.visible = a > 0.01; sheets.forEach((p) => { p.material.uniforms.uOpacity.value = a; }); },
    tick(t) {
      sheets.forEach((p) => {
        const { base, phase } = p.userData;
        p.userData.update(t);
        p.position.set(base[0] + Math.sin(t * 0.13 + phase) * 0.4, base[1] + Math.sin(t * 0.19 + phase) * 0.25, base[2]);
        p.rotation.set(0.35 + Math.sin(t * 0.21 + phase) * 0.2, Math.sin(t * 0.17 + phase) * 0.5, t * 0.05 + phase);
      });
    },
    poke(it, u) { it.poked = u >= 0 ? Math.sin(Math.PI * u) : 0; },
    // 2D hover: the paper is picked up a little, turning slightly, its shadow growing.
    hover(it, near, dx, dy, float) {
      it.lift += (Math.max(near, it.poked || 0) - it.lift) * 0.2;
      it.holder.position.z = it.pivot[2] + float * 0.5;
      it.holder.rotation.set(0, 0, -dx * it.lift * 0.25);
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
