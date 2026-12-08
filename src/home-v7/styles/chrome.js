// Chrome: each letter is built from its real layers (front badge, bevel ring, side wall, back ring, back plate)
// that slot together like an exploded-view product shot. "experiences" assembles transformer-style,
// parts flying in from different sides and spinning into place; the other words close up along depth.
import { Mesh, Object3D, ShaderMaterial, Float32BufferAttribute } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON } from '../shaders.js';
import { loadFont, placeLetters, extrudeLetter, MAX_LETTERS } from '../text.js';

const VERT = /* glsl */ `
attribute float aLetter;
attribute float aWord;
attribute float aLayer;
uniform float uAsm[${MAX_LETTERS}];
uniform float uDis[${MAX_LETTERS}];
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vGlow;
varying float vHero;
vec3 rotAxis(vec3 v, vec3 a, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}
void main() {
  int li = int(aLetter + 0.5);
  bool hero = aWord > 0.5 && aWord < 1.5;
  float L = aLayer;
  // Assembly order: side wall, back ring and plate, front bevel, front badge last.
  float order = L == 2.0 ? 0.0 : (L > 2.5 ? 1.0 : (L == 1.0 ? 2.0 : 3.0));
  float asmP = uAsm[li];
  float delay = order * 0.17;
  float u = clamp((asmP - delay) / 0.45, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - u, 3.0);
  vec3 off; vec3 axis; float ang;
  if (hero) {
    if (order == 0.0) { off = vec3(0.0, -2.6, 0.8); axis = vec3(1.0, 0.0, 0.0); ang = 1.8; }
    else if (order == 1.0) { off = vec3(-3.2, 0.5, -1.8); axis = vec3(0.0, 1.0, 0.0); ang = -2.4; }
    else if (order == 2.0) { off = vec3(3.2, 0.7, 1.4); axis = vec3(0.0, 1.0, 0.0); ang = 2.4; }
    else { off = vec3(0.0, 2.4, 3.6); axis = vec3(0.0, 0.0, 1.0); ang = 3.1416; }
  } else {
    float zs = L == 0.0 ? 2.6 : L == 1.0 ? 1.7 : L == 3.0 ? -1.7 : L == 4.0 ? -2.6 : 0.0;
    off = vec3(0.0, L == 2.0 ? -1.1 : 0.0, zs);
    axis = vec3(0.0, 1.0, 0.0);
    ang = 0.0;
  }
  float dis = uDis[li];
  float ud = clamp((dis - (3.0 - order) * 0.14) / 0.5, 0.0, 1.0);
  float ed = ud * ud;
  vec3 out3 = vec3(-off.x * 0.8, off.y + 2.5, off.z * 1.6 + 1.0);
  float a = ang * (1.0 - e) - ang * ed;
  vec3 p = rotAxis(position, normalize(axis), a) * smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.35, 1.0, ud));
  vec3 n = rotAxis(normal, normalize(axis), a);
  p += off * (1.0 - e) + out3 * ed;
  // A small knock as each part seats, and a flash of light on the seam.
  float since = asmP - delay - 0.45;
  p.z -= 0.04 * sin(clamp(since / 0.06, 0.0, 1.0) * 3.1416);
  vGlow = u >= 1.0 ? exp(-max(since, 0.0) * 12.0) : 0.0;
  vHero = hero ? 1.0 : 0.0;
  vO = position;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = mv.xyz;
  vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = COMMON + /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vGlow;
varying float vHero;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vV);
  vec3 n = normalize(N + vec3(vO.xy * 0.8, 0.0));
  n.xy += 0.03 * vec2(sin(vO.y * 14.0 + uTime * 1.6), cos(vO.x * 11.0 - uTime * 1.3));
  n = normalize(n);
  vec3 R = reflect(-V, n);
  float y = R.y;
  vec3 sky = mix(vec3(0.55, 0.24, 0.36), vec3(1.0, 0.86, 0.82), smoothstep(0.05, 0.8, y));
  vec3 ground = mix(vec3(0.02, 0.005, 0.01), vec3(0.26, 0.1, 0.17), smoothstep(-0.9, 0.0, y));
  vec3 env = mix(ground, sky, smoothstep(-0.02, 0.02, y));
  env += exp(-abs(y - 0.02) * 30.0) * 1.1;
  env += smoothstep(0.62, 0.7, R.x) * (1.0 - smoothstep(0.86, 0.94, R.x)) * 0.9;
  env += vec3(0.65, 0.82, 1.0) * smoothstep(0.6, 0.7, -R.x) * 0.55;
  vec3 c = env + pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.3;
  // "experiences" is anodised rose; the other words are bright steel.
  c = mix(c * vec3(0.93, 0.95, 1.0), c * vec3(1.0, 0.62, 0.64) + vec3(0.06, 0.0, 0.01), vHero);
  c += vGlow * vec3(1.0, 0.95, 0.9);
  gl_FragColor = vec4(c, 1.0);
}
`;

export async function createChrome(ctx) {
  const font = await loadFont('chrome');
  const { letters } = placeLetters([font, font, font], [1, 1.08, 1], { gap: 1.3 });
  const material = new ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { ...ctx.shared, uAsm: { value: new Array(MAX_LETTERS).fill(1) }, uDis: { value: new Array(MAX_LETTERS).fill(0) } },
  });
  const u = material.uniforms;
  const root = new Object3D();
  const items = letters.map((l) => {
    const bt = 0.06 * l.size, depth = 0.3 * l.size;
    const ex = extrudeLetter(l, () => ({ depth, curveSegments: ctx.coarse ? 5 : 7, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.035 * l.size, bevelSegments: ctx.coarse ? 2 : 4 }));
    const geo = toCreasedNormals(ex.geo, 0.5);
    classifyLayers(geo, depth / 2, bt, l);
    const mesh = new Mesh(geo, material);
    const holder = new Object3D();
    holder.position.set(...ex.pivot);
    holder.add(mesh);
    root.add(holder);
    return { holder, mesh, letter: l, half: ex.half, pivot: ex.pivot };
  });
  const words = [0, 1, 2].map((w) => items.filter((it) => it.letter.word === w));
  return {
    key: 'chrome', name: 'Chrome', tone: 'light', bg: 3, bgMode: 5, root, items, materials: [material],
    reset() { u.uAsm.value.fill(1); u.uDis.value.fill(0); },
    enter(w, p) {
      const list = words[w];
      list.forEach((it, i) => {
        const stagger = w === 1 ? 0.035 : 0.05;
        const span = 1 - stagger * (list.length - 1);
        u.uAsm.value[it.letter.index] = Math.min(1.6, Math.max(0, (p - i * stagger) / span) * 1.6);
        u.uDis.value[it.letter.index] = 0;
      });
    },
    exit(w, p) { words[w].forEach((it, i) => { u.uDis.value[it.letter.index] = Math.min(1, Math.max(0, (p - i * 0.03) / 0.75)); }); },
  };
}

// Tag every triangle with the construction layer it belongs to: 0 front badge, 1 front bevel, 2 side wall, 3 back bevel, 4 back plate.
function classifyLayers(geo, halfDepth, bt, l) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const layer = new Float32Array(n);
  const zMax = halfDepth + bt;
  for (let t = 0; t < n / 3; t++) {
    const z = (pos.getZ(t * 3) + pos.getZ(t * 3 + 1) + pos.getZ(t * 3 + 2)) / 3;
    let L = 2;
    if (z > zMax - 1e-4) L = 0;
    else if (z > halfDepth + 1e-4) L = 1;
    else if (z < -zMax + 1e-4) L = 4;
    else if (z < -halfDepth - 1e-4) L = 3;
    layer[t * 3] = layer[t * 3 + 1] = layer[t * 3 + 2] = L;
  }
  geo.setAttribute('aLayer', new Float32BufferAttribute(layer, 1));
  geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(n).fill(l.index), 1));
  geo.setAttribute('aWord', new Float32BufferAttribute(new Float32Array(n).fill(l.word), 1));
}
