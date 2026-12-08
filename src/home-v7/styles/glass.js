// Glass: clear letters that refract the real background, including the glossy shapes floating behind them.
// Arrives by filling each drawn outline from the bottom up. Leaves by being electroplated into chrome
// (the chrome style paints over it from a lightning strike; this style hides where the plating has reached).
import { Mesh, Object3D, ShaderMaterial, Float32BufferAttribute, ExtrudeGeometry, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON } from '../shaders.js';
import { getBase, MAX_LETTERS } from '../text.js';

export const SOLID_VERT = /* glsl */ `
attribute float aLetter;
attribute float aY;
uniform float uFlat[${MAX_LETTERS}];
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vY;
varying float vL;
void main() {
  vO = position;
  vY = aY;
  vL = aLetter;
  vec3 p = position;
  vec3 n = normal;
  float f = uFlat[int(aLetter + 0.5)];
  p.z = mix(p.z, p.z * 0.04 - 0.02, f);
  n = normalize(vec3(n.xy * (1.0 - f * 0.9), n.z));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = mv.xyz;
  vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

// Shared with chrome: how far the plating has spread over each letter, from its strike point.
export const PLATE_GLSL = /* glsl */ `
uniform float uPlateR[${MAX_LETTERS}];
uniform vec3 uStrike[${MAX_LETTERS}];
float plateEdge(float l, vec3 o) { int i = int(l + 0.5); return uPlateR[i] - distance(o, uStrike[i]); }
`;

const FRAG = COMMON + PLATE_GLSL + /* glsl */ `
uniform sampler2D uBgTex;
uniform float uFill[${MAX_LETTERS}];
uniform float uPlated;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vY;
varying float vL;
vec3 bgAt(vec2 uv) { return texture2D(uBgTex, clamp(uv, 0.001, 0.999)).rgb; }
void main() {
  float fill = uFill[int(vL + 0.5)];
  float wave = 0.025 * sin(vO.x * 14.0 + uTime * 5.0);
  if (vY > fill + wave) discard;
  if (uPlated > 0.5 && plateEdge(vL, vO) > 0.0) discard;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vV);
  vec3 L = normalize(vec3(-0.45, 0.65, 0.62));
  float ndv = max(dot(N, V), 0.0);
  vec2 suv = gl_FragCoord.xy / uRes;
  vec3 P = normalize(N + vec3(vO.xy * 0.9, 0.0));
  float th = 1.0 - ndv;
  float pth = 1.0 - max(dot(P, V), 0.0);
  vec2 off = P.xy * (0.06 + 0.12 * th);
  vec3 c = vec3(bgAt(suv - off * 0.8).r, bgAt(suv - off).g, bgAt(suv - off * 1.25).b);
  c = mix(c, vec3(0.97, 0.99, 1.0), 0.05);
  c = mix(c, c * vec3(0.38, 0.5, 0.72), smoothstep(0.25, 0.85, th) * 0.85);
  vec3 R = reflect(-V, P);
  float box = smoothstep(0.32, 0.4, R.y) * (1.0 - smoothstep(0.6, 0.68, R.y)) * smoothstep(-0.75, -0.45, R.x) * (1.0 - smoothstep(0.1, 0.35, R.x));
  float side = smoothstep(0.55, 0.65, R.x) * (1.0 - smoothstep(0.8, 0.9, R.x));
  c += box * 0.75 + side * vec3(1.0, 0.95, 0.92) * 0.35;
  c = mix(c, vec3(1.0), pow(pth, 2.6) * 0.35);
  c += pow(max(dot(reflect(-L, N), V), 0.0), 70.0) * 1.4;
  c *= 1.0 - 0.6 * smoothstep(0.75, 1.0, th);
  float men = (1.0 - smoothstep(0.0, 0.035, abs(vY - fill - wave))) * step(fill, 0.995);
  c += men * vec3(0.9, 0.97, 1.0);
  gl_FragColor = vec4(c, 1.0);
}
`;

// Glossy shapes for the backdrop. They live in the background pass, so the glass refracts them.
const OBJ_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
const OBJ_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity;
varying vec3 vN; varying vec3 vV;
void main() {
  vec3 N = normalize(vN), V = normalize(-vV), L = normalize(vec3(-0.4, 0.8, 0.5));
  float d = dot(N, L) * 0.5 + 0.5;
  vec3 c = uColor * (0.55 + 0.55 * d);
  c += pow(max(dot(reflect(-L, N), V), 0.0), 40.0) * 0.7;
  c += pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.25;
  gl_FragColor = vec4(c, uOpacity);
}
`;

// One bevelled solid per letter, shared by glass and chrome so they can trade places on the same surface.
export function solidFor(l, coarse) {
  if (!l.solid) {
    const depth = 0.26 * l.size, bt = 0.05 * l.size;
    let geo = new ExtrudeGeometry(l.shapes, { depth, curveSegments: coarse ? 6 : 9, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.03 * l.size, bevelSegments: coarse ? 2 : 4 });
    geo.translate(0, 0, -depth / 2);
    geo = toCreasedNormals(geo, 0.55);
    const n = geo.attributes.position.count;
    const aY = new Float32Array(n);
    for (let v = 0; v < n; v++) aY[v] = (geo.attributes.position.getY(v) + l.half) / (2 * l.half);
    geo.setAttribute('aY', new Float32BufferAttribute(aY, 1));
    geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(n).fill(l.index), 1));
    l.solid = geo;
  }
  return l.solid;
}

export async function createGlass(ctx) {
  const letters = await getBase();
  const uniforms = { ...ctx.shared, ...ctx.plate, uFlat: { value: new Array(MAX_LETTERS).fill(0) }, uBgTex: ctx.bgTexture, uPlated: { value: 0 }, uFill: { value: new Array(MAX_LETTERS).fill(1.2) } };
  const material = new ShaderMaterial({ vertexShader: SOLID_VERT, fragmentShader: FRAG, uniforms });
  const root = new Object3D();
  const items = [];
  for (const l of letters) {
    if (l.index % 6 === 5) await new Promise((r) => setTimeout(r, 0));
    const mesh = new Mesh(solidFor(l, ctx.coarse), material);
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(mesh);
    root.add(holder);
    items.push({ holder, mesh, letter: l, half: l.half, pivot: l.pivot });
  }

  // Backdrop shapes, drifting slowly behind the headline.
  const backdrop = new Object3D();
  const objs = [
    { g: new SphereGeometry(0.9, 40, 24), c: [0.94, 0.46, 0.48], p: [-5.4, 1.5, -5] },
    { g: new SphereGeometry(0.55, 32, 20), c: [0.18, 0.59, 0.76], p: [4.6, -1.7, -4] },
    { g: new TorusGeometry(0.75, 0.24, 24, 64), c: [0.15, 0.65, 0.51], p: [3.4, 1.9, -6] },
    { g: new RoundedBoxGeometry(2.2, 1.3, 0.18, 4, 0.16), c: [0.98, 0.97, 0.95], p: [-2.8, -2.0, -5.5] },
    { g: new SphereGeometry(0.35, 24, 16), c: [0.96, 0.77, 0.33], p: [-0.6, 2.3, -3.5] },
    { g: new RoundedBoxGeometry(1.4, 2.4, 0.16, 4, 0.2), c: [0.2, 0.25, 0.45], p: [6.2, 0.3, -7] },
  ].map((o, i) => {
    const m = new Mesh(o.g, new ShaderMaterial({ vertexShader: OBJ_VERT, fragmentShader: OBJ_FRAG, transparent: true, uniforms: { uColor: { value: new Vector3(...o.c) }, uOpacity: { value: 1 } } }));
    m.position.set(...o.p);
    m.userData = { base: o.p, phase: i * 1.7 };
    m.renderOrder = 5;
    backdrop.add(m);
    return m;
  });
  ctx.bgScene.add(backdrop);

  const fill = uniforms.uFill.value;
  return {
    key: 'glass', name: 'Glass', tone: 'dark', bg: 0, root, items, materials: [material, ...objs.map((o) => o.material)],
    reset() { fill.fill(1.2); uniforms.uPlated.value = 0; },
    setBackdrop(a) { backdrop.visible = a > 0.01; objs.forEach((o) => { o.material.uniforms.uOpacity.value = a; }); },
    tick(t) {
      objs.forEach((o) => {
        const { base, phase } = o.userData;
        o.position.set(base[0] + Math.sin(t * 0.21 + phase) * 0.6, base[1] + Math.cos(t * 0.17 + phase) * 0.4, base[2]);
        o.rotation.set(t * 0.1 + phase, t * 0.13, 0);
      });
    },
    // Fill from the bottom up, like glass poured into a mould.
    morphIn(i, m) { uniforms.uPlated.value = 0; fill[i] = m >= 1 ? 1.2 : -0.05 + m * 1.1; },
    // Leaving into chrome: nothing to do here; the plating hides the glass as it spreads.
    morphOut() { uniforms.uPlated.value = 1; },
  };
}
