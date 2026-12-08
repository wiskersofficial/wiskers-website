// Paper: "Interactive" and "at scale" are flat paper cut-outs on a cutting mat. Each letter of "experiences"
// is a real paper net that folds up into a 3D origami letter: the side flaps swing out from under the face,
// then fold up one by one into walls, and a strip of washi tape holds it. Origami pieces drift behind.
// Arrives by finishing the laser piece's flip; leaves by unfolding flat and dissolving into the blueprint.
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, BufferGeometry, Float32BufferAttribute, DoubleSide, PlaneGeometry, TetrahedronGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON } from '../shaders.js';
import { getBase, MAX_LETTERS } from '../text.js';

const VERT = /* glsl */ `
attribute float aLetter;
attribute float aS;
attribute float aFlap;
attribute vec2 aHinge;
attribute vec2 aOut;
uniform float uFold[${MAX_LETTERS}];
uniform float uDepth[${MAX_LETTERS}];
varying vec3 vV;
varying vec3 vP;
varying float vWall;
varying float vL;
float ease(float t) { return t * t * (3.0 - 2.0 * t); }
void main() {
  int li = int(aLetter + 0.5);
  vec3 p = position;
  vWall = 0.0;
  if (aS >= 0.0) {
    // Flaps: folded under the face (pi), swung out flat (0), folded up into walls (pi/2), each on its own beat.
    float f = clamp(uFold[li] * 1.15 - aFlap * 0.3, 0.0, 2.0);
    float th = f < 1.0 ? 3.14159 * (1.0 - ease(f)) : 1.5708 * ease(f - 1.0);
    vec3 dir = vec3(aOut * cos(th), -sin(th));
    p = vec3(aHinge, 0.0) + aS * uDepth[li] * dir;
    p.z -= 0.003 * step(2.6, th);
    vWall = 1.0;
  }
  vP = p;
  vL = aLetter;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = COMMON + /* glsl */ `
uniform vec3 uColor;
uniform float uFade[${MAX_LETTERS}];
uniform float uHalf[${MAX_LETTERS}];
varying vec3 vV;
varying vec3 vP;
varying float vWall;
varying float vL;
void main() {
  int li = int(vL + 0.5);
  // Dissolve into the blueprint: a scan line passes down the letter.
  float scan = (vP.y / max(uHalf[li], 0.01)) * 0.5 + 0.5;
  float fade = uFade[li];
  float edge = scan - (1.0 - fade * 1.25);
  if (fade > 0.0 && edge > 0.0) discard;
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  vec3 V = normalize(-vV);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(vec3(-0.45, 0.75, 0.5));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  vec3 base = uColor * (vWall > 0.5 ? 0.88 : 1.0);
  vec3 c = base * (0.6 + 0.48 * diff);
  if (!gl_FrontFacing) c *= 0.85;
  c *= 0.95 + 0.07 * noise(vec3(gl_FragCoord.xy / uDpr * 0.25, 9.0));
  c = mix(c, vec3(0.7, 0.9, 1.0), (1.0 - smoothstep(0.0, 0.05, -edge)) * step(0.001, fade));
  gl_FragColor = vec4(c, 1.0);
}
`;
const SHADOW_FRAG = /* glsl */ `
uniform float uOpacity;
void main() { gl_FragColor = vec4(0.02, 0.12, 0.09, uOpacity); }
`;
const TAPE_FRAG = COMMON + /* glsl */ `
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float torn = (noise(vec3(vUv.y * 30.0, 4.0, 1.0)) - 0.5) * 0.08;
  if (vUv.x < 0.04 + torn || vUv.x > 0.96 + torn) discard;
  vec3 c = vec3(0.97, 0.83, 0.4) * (0.95 + 0.08 * noise(vec3(vUv * 40.0, 2.0)));
  c = mix(c, vec3(1.0), 0.18 * step(0.5, fract(vUv.x * 6.0 + vUv.y * 2.0)));
  gl_FragColor = vec4(c, 0.82 * uOpacity);
}
`;
const FLOAT_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying vec3 vV;
void main() {
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  if (dot(N, -vV) < 0.0) N = -N;
  float d = clamp(dot(N, normalize(vec3(-0.4, 0.8, 0.5))), 0.0, 1.0);
  gl_FragColor = vec4(uColor * (0.62 + 0.45 * d), uOpacity);
}
`;
const PLAIN_VERT = 'varying vec3 vV; varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }';

// The paper net of one letter: the face, plus one flap per outline edge, hinged on that edge.
function netGeometry(l) {
  const face = new ShapeGeometry(l.shapes, 3);
  const fn = face.attributes.position.count;
  face.setAttribute('aS', new Float32BufferAttribute(new Float32Array(fn).fill(-1), 1));
  face.setAttribute('aFlap', new Float32BufferAttribute(new Float32Array(fn), 1));
  face.setAttribute('aHinge', new Float32BufferAttribute(new Float32Array(fn * 2), 2));
  face.setAttribute('aOut', new Float32BufferAttribute(new Float32Array(fn * 2), 2));
  face.deleteAttribute('uv');
  face.deleteAttribute('normal');
  const pos = [], aS = [], flap = [], hinge = [], out = [];
  let group = 0;
  l.contours(3).forEach(({ pts, hole, cw }) => {
    const outward = hole ? cw : !cw;
    const n = pts.length - 1;
    const segN = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      segN.push(outward ? [dy / len, -dx / len] : [-dy / len, dx / len]);
    }
    const sharp = segN.map((cur, i) => { const prev = segN[(i - 1 + n) % n]; return prev[0] * cur[0] + prev[1] * cur[1] < Math.cos(0.75); });
    // Where the outline curves gently, neighbouring flaps share an averaged edge so the paper stays one band.
    const vNorm = (i, own) => {
      if (sharp[i]) return own;
      const prev = segN[(i - 1 + n) % n], cur = segN[i % n];
      const x = prev[0] + cur[0], y = prev[1] + cur[1], len = Math.hypot(x, y) || 1;
      return [x / len, y / len];
    };
    let r = 0;
    for (let i = 0; i < n; i++) {
      if (i === 0 || sharp[i]) { group++; r = Math.abs(Math.sin((l.index + 1) * 12.9898 + group * 78.233) * 43758.5453) % 1; }
      const a = pts[i], b = pts[i + 1];
      const na = vNorm(i, segN[i]);
      const nb = sharp[(i + 1) % n] ? segN[i] : vNorm((i + 1) % n, segN[i]);
      const quad = [[a, 0, na], [b, 0, nb], [b, 1, nb], [a, 0, na], [b, 1, nb], [a, 1, na]];
      quad.forEach(([p, s, o]) => { pos.push(p.x, p.y, 0); aS.push(s); flap.push(r); hinge.push(p.x, p.y); out.push(o[0], o[1]); });
    }
  });
  const walls = new BufferGeometry();
  walls.setAttribute('position', new Float32BufferAttribute(pos, 3));
  walls.setAttribute('aS', new Float32BufferAttribute(aS, 1));
  walls.setAttribute('aFlap', new Float32BufferAttribute(flap, 1));
  walls.setAttribute('aHinge', new Float32BufferAttribute(hinge, 2));
  walls.setAttribute('aOut', new Float32BufferAttribute(out, 2));
  const geo = mergeGeometries([face.toNonIndexed(), walls]);
  geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(l.index), 1));
  return geo;
}

export async function createPaper(ctx) {
  const letters = await getBase();
  const shared = { uFold: { value: new Array(MAX_LETTERS).fill(2) }, uDepth: { value: new Array(MAX_LETTERS).fill(0) }, uFade: { value: new Array(MAX_LETTERS).fill(0) }, uHalf: { value: new Array(MAX_LETTERS).fill(1) } };
  const mat = (color) => new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide, uniforms: { ...ctx.shared, ...shared, uColor: { value: color } } });
  const cream = mat([0.98, 0.965, 0.93]);
  const coral = mat([0.95, 0.47, 0.48]);
  const tapeMat = new ShaderMaterial({ vertexShader: PLAIN_VERT, fragmentShader: TAPE_FRAG, transparent: true, depthWrite: false, uniforms: { ...ctx.shared, uOpacity: { value: 1 } } });
  const root = new Object3D();
  const fold = shared.uFold.value, fade = shared.uFade.value;
  const items = letters.map((l) => {
    shared.uDepth.value[l.index] = 0.3 * l.size;
    shared.uHalf.value[l.index] = l.half;
    const hero = l.word === 1;
    let geo;
    if (hero) geo = netGeometry(l);
    else {
      geo = new ShapeGeometry(l.shapes, 6).toNonIndexed();
      const n = geo.attributes.position.count;
      ['aS', 'aFlap'].forEach((a) => geo.setAttribute(a, new Float32BufferAttribute(new Float32Array(n).fill(a === 'aS' ? -1 : 0), 1)));
      ['aHinge', 'aOut'].forEach((a) => geo.setAttribute(a, new Float32BufferAttribute(new Float32Array(n * 2), 2)));
      geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(n).fill(l.index), 1));
    }
    const mesh = new Mesh(geo, hero ? coral : cream);
    const shadowMat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false, uniforms: { ...shared, uOpacity: { value: 0.3 } } });
    const shadow = new Mesh(geo, shadowMat);
    shadow.position.set(0.05, -0.07, hero ? -0.32 * l.size : -0.02);
    const card = new Object3D();
    card.add(shadow, mesh);
    let tape = null;
    if (hero && l.index % 3 === 0) {
      tape = new Mesh(new PlaneGeometry(0.42 * l.size, 0.13 * l.size), tapeMat);
      tape.position.set(Math.sin(l.index) * l.halfW * 0.4, l.half * 0.78, 0.01);
      tape.rotation.z = Math.sin(l.index * 5.3) * 0.5;
      tape.visible = false;
      card.add(tape);
    }
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(card);
    root.add(holder);
    return { holder, mesh: card, card, shadow, tape, hero, letter: l, half: l.half, pivot: l.pivot };
  });

  // Origami pieces drifting over the mat, in the background pass.
  const backdrop = new Object3D();
  const plane = new BufferGeometry();
  plane.setAttribute('position', new Float32BufferAttribute([0, 0, 0.9, -0.7, 0, -0.5, 0, 0.05, -0.4, 0, 0, 0.9, 0, 0.05, -0.4, 0.7, 0, -0.5, 0, 0, 0.9, 0, 0.05, -0.4, 0, -0.25, -0.35], 3));
  const floats = [
    { g: plane, c: [0.98, 0.97, 0.94], p: [-5.4, 1.6, -5], s: 1.4 },
    { g: new TetrahedronGeometry(0.7), c: [0.95, 0.5, 0.5], p: [5.2, -1.4, -6], s: 1 },
    { g: plane, c: [0.97, 0.82, 0.4], p: [4.6, 2.2, -7], s: 1.1 },
    { g: new TetrahedronGeometry(0.5), c: [0.75, 0.88, 0.95], p: [-4.2, -2.2, -5], s: 1 },
    { g: new TetrahedronGeometry(0.4), c: [0.98, 0.97, 0.94], p: [0.5, 2.6, -6], s: 1 },
  ].map((o, i) => {
    const m = new Mesh(o.g, new ShaderMaterial({ vertexShader: PLAIN_VERT, fragmentShader: FLOAT_FRAG, side: DoubleSide, transparent: true, uniforms: { uColor: { value: o.c }, uOpacity: { value: 1 } } }));
    m.position.set(...o.p); m.scale.setScalar(o.s); m.userData = { base: o.p, phase: i * 2.1 }; m.renderOrder = 5;
    backdrop.add(m);
    return m;
  });
  ctx.bgScene.add(backdrop);

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (t) => t * t * (3 - 2 * t);
  const back = (t) => { const k = 1.8; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
  const lift = (it, a) => { it.shadow.material.uniforms.uOpacity.value = 0.32 * a; it.shadow.position.x = 0.05 * a; it.shadow.position.y = -0.07 * a; };
  return {
    key: 'paper', name: 'Paper', tone: 'light', bg: 4, root, items, materials: [cream, coral, tapeMat, items[0].shadow.material, ...floats.map((f) => f.material)],
    reset() { items.forEach((it) => { fold[it.letter.index] = 2; fade[it.letter.index] = 0; it.card.rotation.y = 0; it.card.visible = true; lift(it, 1); if (it.tape) { it.tape.visible = true; it.tape.scale.setScalar(1); } }); },
    setBackdrop(a) { backdrop.visible = a > 0.01; floats.forEach((f) => { f.material.uniforms.uOpacity.value = a; }); },
    tick(t) {
      floats.forEach((f) => {
        const { base, phase } = f.userData;
        f.position.set(base[0] + Math.sin(t * 0.19 + phase) * 0.5, base[1] + Math.cos(t * 0.23 + phase) * 0.35, base[2]);
        f.rotation.set(Math.sin(t * 0.3 + phase) * 0.4, t * 0.2 + phase, Math.cos(t * 0.25) * 0.2);
      });
    },
    // Finish the flip the laser piece started, then (for "experiences") unfold the flaps and fold the box up.
    morphIn(i, m) {
      const it = items[i];
      fade[i] = 0;
      const flip = clamp01((m - 0.45) / 0.2);
      it.card.visible = m > 0.45;
      it.card.rotation.y = -(1 - ease(flip)) * Math.PI / 2;
      lift(it, ease(clamp01((m - 0.6) / 0.25)));
      if (it.hero) {
        fold[i] = 2 * clamp01((m - 0.6) / 0.38);
        if (it.tape) { const k = clamp01((m - 0.94) / 0.06); it.tape.visible = k > 0; it.tape.scale.setScalar(Math.max(0.001, back(k))); }
      } else fold[i] = 2;
    },
    // Unfold flat, then dissolve into the drawing.
    morphOut(i, m) {
      const it = items[i];
      if (it.hero) fold[i] = 2 - clamp01(m / 0.35);
      if (it.tape) it.tape.visible = m < 0.2;
      lift(it, 1 - clamp01(m / 0.3));
      fade[i] = clamp01((m - 0.3) / 0.6);
      it.card.visible = m < 0.95;
    },
  };
}
