// Paper: "Interactive" and "at scale" are crisp white paper cut-outs; on hover they are picked up (they lift and
// their shadow grows). Each letter of "experiences" is folded paper: every stroke is creased along its spine into
// faceted ridges, and the fold travels across the letter as it forms. The backdrop is an unfolded origami sheet.
// Arrives by rising up through the laser-cut slots; leaves by flattening and dissolving into the blueprint.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, Float32BufferAttribute, DoubleSide, BufferGeometry } from 'three';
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
const PLANE_VERT = 'varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }';
const PLANE_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying vec3 vV;
void main() {
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  if (dot(N, -vV) < 0.0) N = -N;
  float d = clamp(dot(N, normalize(vec3(-0.4, 0.8, 0.5))), 0.0, 1.0);
  gl_FragColor = vec4(uColor * (0.62 + 0.45 * d), uOpacity);
}
`;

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
    const mesh = new Mesh(geo, hero ? coral : white);
    const sm = new ShaderMaterial({ vertexShader: VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false, uniforms: { ...shared, uOpacity: { value: 0.22 } } });
    const shadow = new Mesh(geo, sm);
    shadow.position.set(0.04, -0.06, -0.03);
    const card = new Object3D();
    card.add(shadow, mesh);
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(card);
    root.add(holder);
    items.push({ holder, card, shadow, hero, letter: l, half: l.half, pivot: l.pivot, lift: 0 });
  }

  // A few paper planes gliding across the sheet, in the background pass.
  const backdrop = new Object3D();
  const planeGeo = new BufferGeometry();
  planeGeo.setAttribute('position', new Float32BufferAttribute([0, 0, 0.9, -0.7, 0, -0.5, 0, 0.05, -0.4, 0, 0, 0.9, 0, 0.05, -0.4, 0.7, 0, -0.5, 0, 0, 0.9, 0, 0.05, -0.4, 0, -0.25, -0.35], 3));
  const planes = [[0.99, 0.98, 0.96, -5.6, 1.7, -5, 1.3], [0.95, 0.5, 0.5, 5.4, -1.6, -6, 1.0], [0.6, 0.78, 0.92, 4.4, 2.3, -7, 0.9]].map((o, i) => {
    const m = new Mesh(planeGeo, new ShaderMaterial({ vertexShader: PLANE_VERT, fragmentShader: PLANE_FRAG, side: DoubleSide, transparent: true, uniforms: { uColor: { value: o.slice(0, 3) }, uOpacity: { value: 1 } } }));
    m.position.set(o[3], o[4], o[5]); m.scale.setScalar(o[6]); m.userData = { base: o.slice(3, 6), phase: i * 2.1 }; m.renderOrder = 5;
    backdrop.add(m);
    return m;
  });
  ctx.bgScene.add(backdrop);

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const back = (t) => { const k = 1.6; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
  const place = (it, rise, lift) => {
    it.card.position.z = -0.45 * (1 - rise) + 0.12 * lift;
    it.card.scale.setScalar(0.94 + 0.06 * rise);
    it.shadow.material.uniforms.uOpacity.value = 0.22 * Math.max(0, rise) * (1 + lift * 0.6);
    it.shadow.position.set(0.04 + 0.08 * lift, -0.06 - 0.1 * lift, -0.03 - 0.1 * lift);
  };
  return {
    key: 'paper', name: 'Paper', tone: 'dark', bg: 4, root, items, materials: [white, coral, shadowMat, ...planes.map((p) => p.material)],
    reset() { items.forEach((it) => { crease[it.letter.index] = 1; fade[it.letter.index] = 0; it.card.visible = true; it.busy = false; place(it, 1, it.lift); }); },
    setBackdrop(a) { backdrop.visible = a > 0.01; planes.forEach((p) => { p.material.uniforms.uOpacity.value = a; }); },
    tick(t) {
      planes.forEach((p) => {
        const { base, phase } = p.userData;
        p.position.set(base[0] + Math.sin(t * 0.17 + phase) * 0.8, base[1] + Math.sin(t * 0.31 + phase) * 0.3, base[2]);
        p.rotation.set(0.25 + Math.sin(t * 0.4 + phase) * 0.15, -0.6 + Math.sin(t * 0.2 + phase) * 0.3, Math.sin(t * 0.33 + phase) * 0.25);
      });
    },
    // 2D hover: the paper is picked up a little, turning slightly, its shadow growing.
    hover(it, near, dx, dy, float) {
      it.lift += (near - it.lift) * 0.2;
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
