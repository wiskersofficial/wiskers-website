// Glass: clear letters that refract the real background, including the glossy shapes floating behind them.
// Arrives by filling each drawn outline from the bottom up. Leaves by being electroplated into chrome
// (the chrome style paints over it from a lightning strike; this style hides where the plating has reached).
import { Mesh, Object3D, ShaderMaterial, Float32BufferAttribute, ExtrudeGeometry, EdgesGeometry, BackSide, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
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
  // Cracks run ahead of the chrome plating, radiating from the lightning strike.
  if (uPlated > 0.5) {
    int li = int(vL + 0.5);
    float R = uPlateR[li];
    vec3 rel = vO - uStrike[li];
    float d = length(rel.xy);
    float reach = R * 1.5 + 0.12;
    if (R > 0.0 && R < 90.0 && d < reach) {
      float a = atan(rel.y, rel.x) / 6.2832 * 11.0 + noise(vec3(d * 7.0, vL, 1.0)) * 0.9;
      float f = min(fract(a), 1.0 - fract(a)) * 0.571 * d;
      float ray = 1.0 - smoothstep(0.004, 0.011, f);
      float ring = (1.0 - smoothstep(0.004, 0.01, abs(fract(d * 3.2 + noise(vec3(a, 2.0, vL)) * 0.3) - 0.5) * 0.31)) * step(0.55, hash(vec3(floor(a), floor(d * 3.2), vL)));
      float k = max(ray, ring) * smoothstep(reach, reach * 0.7, d);
      c = mix(c, vec3(1.0), k * 0.95);
    }
  }
  // A slow glint sweeps across the glass every few seconds.
  float sx = fract(uTime * 0.09) * 2.4 - 0.7;
  c += exp(-pow((suv.x - sx - suv.y * 0.35) * 14.0, 2.0)) * (0.12 + 0.35 * pth);
  float men = (1.0 - smoothstep(0.0, 0.035, abs(vY - fill - wave))) * step(fill, 0.995);
  c += men * vec3(0.9, 0.97, 1.0);
  gl_FragColor = vec4(c, 1.0);
}
`;

// Backdrop objects drawn like Michael Craig-Martin: one flat bold colour each, a thick black outline,
// and black drawing lines on the hard edges. They sit in the background pass, so the glass bends them.
const FILL_VERT = /* glsl */ `
varying vec3 vN;
void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const FILL_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity;
varying vec3 vN;
void main() {
  float side = step(0.35, dot(normalize(vN), normalize(vec3(-0.5, 0.6, 0.6))));
  gl_FragColor = vec4(uColor * (0.9 + 0.1 * side), uOpacity);
}
`;
const HULL_VERT = /* glsl */ `
uniform float uWidth;
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * uWidth, 1.0); }
`;
const HULL_FRAG = /* glsl */ `
uniform float uOpacity;
void main() { gl_FragColor = vec4(0.035, 0.082, 0.251, uOpacity); }
`;
const PALETTE = [[0.2, 0.75, 0.75], [0.55, 0.43, 0.85], [0.71, 0.86, 0.3], [1.0, 0.83, 0.25], [0.18, 0.59, 0.76], [0.9, 0.29, 0.31], [1.0, 1.0, 1.0], [0.98, 0.58, 0.31]];
const SPOTS = [[-5.4, 1.1, -5, 3.2], [5.6, -1.3, -4.5, 3.0], [2.4, 1.7, -7, 4.0], [-3.9, -1.9, -5, 3.3], [-0.5, 2.9, -7.5, 2.8], [7.4, 1.6, -8, 3.3], [-8.6, 0.2, -8, 5.2], [1.4, -2.5, -5.5, 2.6]];

async function loadDrawnObjects(ctx, backdrop, lineMats) {
  let list = [];
  try { list = await (await fetch('/hero/objects/objects.json')).json(); } catch { return []; }
  const loader = new GLTFLoader();
  const made = [];
  await Promise.all(list.map(async (entry, i) => {
    try {
      const gltf = await loader.loadAsync(`/hero/objects/${entry.file}`);
      let geo = null;
      gltf.scene.traverse((o) => { if (o.isMesh && !geo) geo = o.geometry; });
      if (!geo) return;
      const spot = SPOTS[i % SPOTS.length];
      const color = entry.color || PALETTE[i % PALETTE.length];
      const fill = new Mesh(geo, new ShaderMaterial({ vertexShader: FILL_VERT, fragmentShader: FILL_FRAG, transparent: true, uniforms: { uColor: { value: color }, uOpacity: { value: 1 } } }));
      // Outline: a slightly fattened copy, drawn inside out in black, using smooth normals so corners stay closed.
      const smooth = mergeVertices(geo.clone().deleteAttribute('normal'));
      smooth.computeVertexNormals();
      const hull = new Mesh(smooth, new ShaderMaterial({ vertexShader: HULL_VERT, fragmentShader: HULL_FRAG, side: BackSide, transparent: true, uniforms: { uWidth: { value: 0.017 }, uOpacity: { value: 1 } } }));
      const lm = new LineMaterial({ color: 0x091540, linewidth: 2.4, transparent: true, opacity: 1 });
      lm.resolution.copy(ctx.lineRes);
      lineMats.push(lm);
      const edges = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(geo, 35)), lm);
      const obj = new Object3D();
      obj.add(hull, fill, edges);
      obj.scale.setScalar(spot[3]);
      obj.position.set(spot[0], spot[1], spot[2]);
      obj.userData = { base: spot, phase: i * 1.37, spin: entry.spin ?? 0.25, tilt: entry.tilt ?? 0.3 };
      obj.traverse((o) => { o.renderOrder = 5; o.frustumCulled = false; });
      backdrop.add(obj);
      made.push(obj);
    } catch { /* a missing model is skipped */ }
  }));
  return made;
}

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

  const backdrop = new Object3D();
  ctx.bgScene.add(backdrop);
  const lineMats = [];
  let objs = [];
  loadDrawnObjects(ctx, backdrop, lineMats).then((o) => { objs = o; setOpacity(lastBackdrop); });
  let lastBackdrop = 1;
  const setOpacity = (a) => {
    objs.forEach((o) => o.traverse((m) => { if (m.material?.uniforms?.uOpacity) m.material.uniforms.uOpacity.value = a; }));
    lineMats.forEach((m) => { m.opacity = a; });
  };

  const fill = uniforms.uFill.value;
  return {
    key: 'glass', name: 'Glass', tone: 'dark', bg: 0, root, items, materials: [material],
    reset() { fill.fill(1.2); uniforms.uPlated.value = 0; },
    setBackdrop(a) { lastBackdrop = a; backdrop.visible = a > 0.01; setOpacity(a); },
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); },
    tick(t) {
      objs.forEach((o) => {
        const { base, phase, spin, tilt } = o.userData;
        o.position.set(base[0] + Math.sin(t * 0.19 + phase) * 0.5, base[1] + Math.cos(t * 0.16 + phase) * 0.35, base[2]);
        o.rotation.set(Math.sin(t * 0.3 + phase) * tilt, t * spin + phase, Math.sin(t * 0.21 + phase) * tilt * 0.5);
      });
    },
    // Fill from the bottom up, like glass poured into a mould.
    morphIn(i, m) { uniforms.uPlated.value = 0; fill[i] = m >= 1 ? 1.2 : -0.05 + m * 1.1; },
    // Leaving into chrome: nothing to do here; the plating hides the glass as it spreads.
    morphOut() { uniforms.uPlated.value = 1; },
  };
}
