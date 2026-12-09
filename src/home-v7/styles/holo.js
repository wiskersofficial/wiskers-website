// Hologram: the headline is projected light, 3D and a little translucent, rising in a faint beam from a smoked-glass
// interface table. Strips of it flicker now and then, half a word at a time. Behind it, a glass plinth holds a
// living miniature world that is rebuilt whenever a choice is made at the table: the lit button sinks, the old
// world flickers out in strips and dissolves (and the letters flicker with it), tiles flicker on, the ground
// sweeps across, trees grow, then sun, clouds and weather arrive. Each choice ticks the "choices logged"
// counter: what a visitor explores becomes the signal. Worlds: tropical, alpine, storm. While the scene holds,
// the letters come loose twice (stacking back into their words, then a wave in depth) and return in time.
// Arrives in place: the workshop lights dim and the letters print upward out of the plywood's cuts, then the
// board dissolves into the table as the camera rises. Leaves by flickering to its wireframe tile grid while the
// camera dives straight down onto it, zoomed so the tiles line up with the blueprint's grid, which takes over.
import {
  Mesh, Object3D, ShaderMaterial, MeshBasicMaterial, ExtrudeGeometry, PlaneGeometry, BoxGeometry, BufferGeometry, BufferAttribute,
  Float32BufferAttribute, InstancedMesh, InstancedBufferAttribute, Matrix4, Quaternion, Euler, Vector3, Vector4,
  Color, TextureLoader, RepeatWrapping, ClampToEdgeWrapping, CanvasTexture, Sprite, SpriteMaterial, AdditiveBlending,
  NormalBlending, DoubleSide, LineSegments, Points, CatmullRomCurve3, TubeGeometry, SRGBColorSpace, LinearFilter, Shape, LatheGeometry, Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { COMMON } from '../shaders.js';
import { getBase, rng, MAX_LETTERS } from '../text.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const back = (t) => { const k = 2.2; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
const lerp = (a, b, t) => a + (b - a) * t;
const MAX_TREES = 24;
const PITCH = 0.5;
const BUILD = 2.3; // seconds for one world to build
const BREAK = 0.75; // seconds for the old world to flicker out

// ——— The letters: projected light. ———
const LETTER_VERT = /* glsl */ `
attribute float aLetter;
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vL; varying vec3 vG;
void main() {
  vP = position; vL = aLetter;
  vG = (modelMatrix * vec4(position, 1.0)).xyz;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;
const LETTER_FRAG = COMMON + /* glsl */ `
uniform float uPrint[${MAX_LETTERS}];
uniform float uHalf[${MAX_LETTERS}];
uniform float uGlow[${MAX_LETTERS}];
uniform float uFace[${MAX_LETTERS}];
uniform vec3 uKey;
uniform float uWarm;
uniform float uGlitch;
uniform float uDepth;
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vL; varying vec3 vG;
void main() {
  int i = int(vL + 0.5);
  float y01 = vP.y / max(uHalf[i] * 2.0, 0.01) + 0.5;
  float pr = uPrint[i];
  if (y01 > pr) discard;
  vec3 N = normalize(vN), V = normalize(-vV);
  float facing = abs(dot(N, V));
  float cap = smoothstep(0.75, 0.95, abs(N.z));
  float fres = pow(1.0 - facing, 2.0);
  // How deep into the letter this point is: the light is brightest at the front face and fades back.
  float d01 = clamp((uDepth * 0.5 - vP.z) / uDepth, 0.0, 1.0);
  // Fine scanlines in screen space and a slow bright band rolling up through the light.
  float sl = 0.74 + 0.26 * step(0.5, fract(gl_FragCoord.y / uDpr / 3.0));
  float band = exp(-pow(fract(vG.y * 0.22 - uTime * 0.28 + vL * 0.013) - 0.5, 2.0) * 90.0);
  vec3 cyan = vec3(0.45, 0.86, 1.0);
  vec3 core = mix(cyan, vec3(1.0), 0.6);
  vec3 c = core * mix(0.42, 0.92, cap) * sl;
  // The sides: light thinning out into the depth, with a colour fringe where projected light splits.
  c += mix(vec3(0.0, 0.55, 1.0), vec3(1.0, 0.3, 0.75), step(0.0, N.x)) * (1.0 - cap) * 0.3 * (1.0 - d01);
  c += cyan * fres * 0.75 + vec3(0.8, 0.95, 1.0) * band * 0.35;
  c *= mix(vec3(1.0), uKey, 0.45) * (1.0 + uGlow[i] * 0.55);
  // Strips of the projection flicker: a band across half a word drops out or flares for a few frames.
  vec2 cell = vec2(floor(vG.x * 0.42 + 0.5), floor(vG.y * 4.2));
  float slot = floor(uTime * 11.0);
  float h = hash(vec3(cell, slot));
  float drop = step(0.982 - uGlitch * 0.3, h);
  float flare = step(0.993 - uGlitch * 0.1, hash(vec3(cell + 7.0, slot)));
  c *= 1.0 - 0.75 * drop;
  c += vec3(0.6, 0.9, 1.0) * flare * 0.5;
  // The print head: a bright slice at the top of what has been printed so far, red-hot cooling to light.
  float cut = exp(-max(pr - y01, 0.0) * 55.0) * step(pr, 1.02);
  vec3 hot = mix(vec3(1.0, 0.36, 0.16), vec3(0.75, 0.95, 1.0), clamp(pr * 1.3 - uWarm * 0.6, 0.0, 1.0));
  c += hot * cut * 1.8;
  float a = mix(0.36, 0.8, cap) * (1.0 - 0.55 * d01 * (1.0 - cap)) * uFace[i] * (1.0 - 0.7 * drop) + cut;
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
}
`;

// A soft dark backing behind each letter, so the light still reads over bright snow and sky.
const HALO_FRAG = /* glsl */ `
uniform float uPrint[${MAX_LETTERS}];
uniform float uHalf[${MAX_LETTERS}];
uniform float uFace[${MAX_LETTERS}];
uniform float uBacking;
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying float vL;
void main() {
  int i = int(vL + 0.5);
  if (vP.y / max(uHalf[i] * 2.0, 0.01) + 0.5 > uPrint[i]) discard;
  gl_FragColor = vec4(0.01, 0.025, 0.05, uBacking * uFace[i]);
}
`;

// ——— The world: trees, ground tiles, table, plinth. One light rig shared by every world material. ———
// The world appears and disappears as a hologram: a fine screen-door dissolve plus strips that drop out.
const DISSOLVE = /* glsl */ `
uniform float uVis; uniform float uGlitch;
bool holoGone() {
  vec2 px = floor(gl_FragCoord.xy / uDpr);
  if (hash(vec3(px, 1.7)) > uVis) return true;
  float band = floor(gl_FragCoord.y / uDpr / 7.0);
  return uGlitch > 0.0 && hash(vec3(band, floor(uTime * 16.0), 4.1)) < uGlitch * 0.45;
}
`;
const LIGHT = /* glsl */ `
uniform vec3 uKeyCol; uniform vec3 uAmb; uniform vec3 uKeyDir; uniform float uWire; uniform float uFade;
vec3 shade(vec3 albedo, vec3 N) {
  float d = max(dot(normalize(N), normalize(uKeyDir)), 0.0);
  return albedo * (uAmb + uKeyCol * d);
}
`;
const TREE_VERT = /* glsl */ `
attribute vec3 aBase; attribute float aTree; attribute float aH; attribute vec2 aUv;
uniform float uGrow[${MAX_TREES}];
uniform float uTime; uniform float uWind;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH;
void main() {
  int t = int(aTree + 0.5);
  float g = uGrow[t];
  vec3 p = aBase + (position - aBase) * g;
  float sway = sin(uTime * (1.1 + uWind * 2.2) + aTree * 1.7) * (0.02 + uWind * 0.14) + uWind * 0.34;
  p.x += sway * aH * aH * g;
  p.z += cos(uTime * 0.9 + aTree) * 0.015 * aH * aH * g;
  vUv = aUv; vH = aH;
  vN = normalize(normal);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const TREE_FRAG = COMMON + DISSOLVE + LIGHT + /* glsl */ `
uniform sampler2D uTex; uniform vec3 uTint; uniform float uCut;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH;
void main() {
  vec4 t = texture2D(uTex, vUv);
  if (uWire > 0.5) {
    // Wireframe: only the silhouette of each leaf, drawn in light.
    float e = 1.0 - smoothstep(0.0, 0.16, abs(t.a - 0.5));
    if (e < 0.05) discard;
    gl_FragColor = vec4(vec3(0.75, 0.93, 1.0), e * uFade);
    return;
  }
  if (t.a < uCut || holoGone()) discard;
  vec3 N = gl_FrontFacing ? vN : -vN;
  vec3 c = shade(t.rgb * uTint, N + vec3(0.0, 0.6, 0.0));
  c *= 0.75 + 0.35 * vH;
  gl_FragColor = vec4(c, uFade);
}
`;
const TILE_VERT = /* glsl */ `
attribute vec4 aTile;
varying vec3 vW; varying vec3 vN; varying vec3 vLocal; varying float vTop;
void main() {
  vLocal = position;
  vTop = step(0.49, position.y);
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const TILE_FRAG = COMMON + DISSOLVE + LIGHT + /* glsl */ `
uniform sampler2D uGround; uniform vec3 uSoil; uniform vec4 uTrees[${MAX_TREES}]; uniform float uWet; uniform float uScale;
uniform vec2 uOrigin; uniform float uWipe; uniform float uWipeW; uniform float uGain; uniform float uPW; uniform float uBlueLine;
varying vec3 vW; varying vec3 vN; varying vec3 vLocal; varying float vTop;
void main() {
  vec2 g = (vW.xz - uOrigin) / uScale;
  if (uWire > 0.5) {
    // Wireframe: thin lines along the tile edges, the same weight and colour as the blueprint's grid.
    if (vTop < 0.5) discard;
    vec2 q = 0.5 - abs(vLocal.xz);
    vec2 w = fwidth(vLocal.xz) * 1.2;
    float e = 1.0 - smoothstep(0.0, 1.0, min(q.x / w.x, q.y / w.y));
    if (e < 0.02) discard;
    gl_FragColor = vec4(vec3(0.70, 0.88, 1.0), e * mix(0.85, 0.3, uBlueLine) * uFade);
    return;
  }
  if (holoGone()) discard;
  vec3 soil = uSoil * (0.8 + 0.2 * fract(sin(dot(floor(vW.xz * 7.0), vec2(12.9, 78.2))) * 43758.5));
  vec3 top = texture2D(uGround, g * 0.6).rgb;
  top = mix(top, vec3(0.9, 0.93, 0.98) * (0.85 + 0.15 * top.b), uGain);
  // The ground sweeps across the fresh tiles from left to right.
  float wipe = smoothstep(uWipe * (1.0 + uWipeW) - uWipeW, uWipe * (1.0 + uWipeW), (vW.x - uOrigin.x) / uPW + 0.5);
  vec3 alb = mix(soil, top, vTop);
  // Soft contact shadows under each tree.
  float sh = 0.0;
  for (int k = 0; k < ${MAX_TREES}; k++) {
    vec4 t = uTrees[k];
    if (t.w <= 0.0) continue;
    vec2 d = vW.xz - t.xy - vec2(0.12, -0.05) * t.z;
    sh = max(sh, exp(-dot(d, d) / (t.z * t.z) * 2.2) * t.w);
  }
  vec3 c = shade(alb, vN);
  c *= 1.0 - 0.55 * sh * vTop;
  // Wet ground in the storm: darker, with a cold sheen.
  float sheen = pow(0.5 + 0.5 * sin(vW.x * 2.1 + vW.z * 3.7 + sin(vW.z * 9.0)), 6.0);
  c = mix(c, c * vec3(0.32, 0.36, 0.38) + vec3(0.1, 0.13, 0.17) * sheen, uWet * vTop);
  c *= mix(0.55, 1.0, vTop);
  // Before the ground sweeps over a tile it is still projected light: dark glass with lit edges.
  vec3 la = abs(vLocal);
  float edge = step(0.46, max(la.x, la.z));
  vec3 holo = vec3(0.03, 0.07, 0.1) + vec3(0.35, 0.85, 1.0) * edge * 0.7;
  c = mix(c, holo, wipe);
  gl_FragColor = vec4(c, uFade);
}
`;
const TABLE_VERT = /* glsl */ `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const TABLE_FRAG = COMMON + /* glsl */ `
uniform vec3 uKeyCol; uniform float uFade; uniform float uWire; uniform vec2 uPool; uniform vec2 uSize; uniform float uBlue;
varying vec3 vW;
void main() {
  vec2 p = vW.xz;
  // Smoked glass: near-black, a faint engineering grid, a soft pool of light under the plinth and the headline.
  vec3 c = vec3(0.018, 0.022, 0.03);
  vec2 gq = abs(fract(p * 1.6) - 0.5);
  float grid = 1.0 - smoothstep(0.0, fwidth(p.x * 1.6) * 1.2, min(gq.x, gq.y));
  c += vec3(0.25, 0.45, 0.6) * grid * 0.045;
  vec2 d = (p - uPool) / uSize;
  c += vec3(0.25, 0.6, 0.85) * exp(-dot(d, d) * 1.6) * 0.16;
  c += uKeyCol * exp(-dot(d, d) * 0.7) * 0.05;
  // The table's bevelled edge catches a thin line of light.
  c = mix(c, vec3(0.043, 0.20, 0.36), uBlue);
  gl_FragColor = vec4(c, uFade);
}
`;
const DESK_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform float uFade;
varying vec3 vW;
void main() { vec3 w = texture2D(uTex, vW.xz / 7.0 + vec2(0.13, 0.31)).rgb * 0.55; gl_FragColor = vec4(w, uFade); }
`;
// The plinth's front face: dark glass with a row of chevrons that light up in a sweep while a world builds.
const FACE_FRAG = /* glsl */ `
uniform float uSweep; uniform float uFade; uniform float uW; uniform float uBlue;
varying vec2 vUv;
void main() {
  vec2 p = vec2((vUv.x - 0.5) * uW, vUv.y - 0.5);
  vec3 c = vec3(0.02, 0.05, 0.07);
  float x = p.x * 7.0;
  float cell = floor(x);
  vec2 q = vec2(fract(x) - 0.5, p.y);
  float chev = abs(q.x * 1.6 - abs(q.y) * 1.4 + 0.1);
  float on = 1.0 - smoothstep(0.06, 0.11, chev);
  on *= step(abs(q.y), 0.24);
  float u = (cell / 7.0) / uW + 0.5;
  float lit = exp(-pow((u - uSweep) * 7.0, 2.0)) + 0.18;
  c += vec3(0.35, 0.85, 1.0) * on * lit * 1.2;
  c += vec3(0.35, 0.85, 1.0) * (1.0 - smoothstep(0.0, 0.06, 0.5 - abs(p.y))) * 0.5;
  c = mix(c, vec3(0.05, 0.22, 0.38), uBlue * 0.8);
  gl_FragColor = vec4(c, uFade);
}
`;
const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const CARD_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform float uFade; uniform float uIn;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(uTex, vUv);
  // Cards wipe on from their left edge.
  float w = smoothstep(uIn * 1.2 - 0.2, uIn * 1.2, vUv.x);
  gl_FragColor = vec4(t.rgb, t.a * uFade * (1.0 - w));
}
`;
// Table hardware: dark smoked glass with a lit rim, lit by the world's key light.
const UI_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vWN; varying vec3 vV;
void main() {
  vN = normalize(normalMatrix * normal);
  vWN = normalize(mat3(modelMatrix) * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;
const UI_FRAG = /* glsl */ `
uniform vec3 uBase; uniform vec3 uRim; uniform vec3 uKeyCol; uniform vec3 uKeyDir; uniform float uFade; uniform float uGlow;
varying vec3 vN; varying vec3 vWN; varying vec3 vV;
void main() {
  vec3 N = normalize(vN), V = normalize(-vV), WN = normalize(vWN);
  float f = pow(1.0 - abs(dot(N, V)), 2.5);
  float key = max(dot(WN, normalize(uKeyDir)), 0.0);
  float top = smoothstep(0.7, 0.98, WN.y);
  vec3 c = uBase * (0.45 + 0.55 * key) + uKeyCol * 0.05 * key;
  // A soft studio reflection across the top, and light caught by the bevelled edge.
  c += vec3(0.5, 0.65, 0.8) * 0.06 * top * smoothstep(-0.4, 0.6, V.y);
  c += uRim * (f * 0.55 + (1.0 - top) * 0.12 + uGlow * 0.8 * (1.0 - top));
  gl_FragColor = vec4(c, 0.94 * uFade);
}
`;
// The projection: a faint fan of light rising from the table's emitters up through the headline.
const BEAM_FRAG = COMMON + /* glsl */ `
uniform float uAmt; uniform float uGlitch;
varying vec2 vUv;
void main() {
  vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
  float spread = 0.25 + p.y * 0.75;
  float x = p.x / spread;
  if (abs(x) > 1.0) discard;
  float rays = 0.55 + 0.45 * sin(x * 38.0 + sin(x * 11.0) * 2.0);
  float fall = pow(1.0 - p.y, 1.6) * smoothstep(1.0, 0.75, abs(x)) * smoothstep(0.0, 0.05, p.y);
  float motes = step(0.996, hash(vec3(floor(gl_FragCoord.xy / uDpr / 2.0), floor(uTime * 6.0))));
  float a = (fall * (0.11 + 0.1 * rays) + motes * fall * 0.8) * uAmt * (1.0 - 0.5 * uGlitch);
  gl_FragColor = vec4(vec3(0.45, 0.85, 1.0) * a, 1.0);
}
`;

const RAIN_VERT = /* glsl */ `
attribute float aEnd;
uniform float uTime; uniform vec3 uBox; uniform vec3 uCentre; uniform float uLen;
varying float vEnd;
void main() {
  vEnd = aEnd;
  vec3 p = position;
  float y = fract(p.y - uTime * 1.6);
  vec3 w = uCentre + vec3((p.x - 0.5) * uBox.x - y * uBox.y * 0.06, y * uBox.y - aEnd * uLen, (p.z - 0.5) * uBox.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;
const RAIN_FRAG = /* glsl */ `
uniform float uAmt;
varying float vEnd;
void main() { gl_FragColor = vec4(vec3(0.85, 0.92, 1.0), (1.0 - vEnd * 0.7) * uAmt); }
`;
const SNOW_VERT = /* glsl */ `
uniform float uTime; uniform vec3 uBox; uniform vec3 uCentre; uniform float uDpr; uniform float uSize;
varying float vA;
void main() {
  vec3 p = position;
  float y = fract(p.y - uTime * 0.12);
  vec3 w = uCentre + vec3((p.x - 0.5) * uBox.x + sin(uTime * 0.8 + p.z * 20.0) * 0.08, y * uBox.y, (p.z - 0.5) * uBox.z);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vA = smoothstep(0.0, 0.1, y) * smoothstep(1.0, 0.8, y);
  gl_PointSize = uSize * uDpr * (12.0 / -mv.z) * (0.6 + 0.8 * fract(p.z * 13.7));
  gl_Position = projectionMatrix * mv;
}
`;
const SNOW_FRAG = /* glsl */ `
uniform float uAmt;
varying float vA;
void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0), (1.0 - d * 2.0) * vA * uAmt * 0.9); }
`;

const WORLDS = [
  { name: 'TROPICAL', sub: 'SUNNY · 31°', ground: 'grass', soil: [0.36, 0.25, 0.16], tree: 'palm', key: [1.25, 1.02, 0.74], amb: [0.2, 0.25, 0.33], dir: [-0.6, 0.75, 0.35], sun: 1, clouds: 3, cloudTint: [1.6, 1.56, 1.48], rain: 0, snow: 0, wet: 0, wind: 0.1, values: [0.82, 0.55, 0.7, 0.9, 0.62], letter: [1.0, 0.9, 0.75] },
  { name: 'ALPINE', sub: 'SNOW · −4°', ground: 'snow', soil: [0.55, 0.58, 0.64], tree: 'pine', key: [0.95, 1.0, 1.1], amb: [0.34, 0.39, 0.5], dir: [0.5, 0.8, 0.4], sun: 0, clouds: 3, cloudTint: [1.5, 1.55, 1.65], rain: 0, snow: 1, wet: 0, wind: 0.05, values: [0.6, 0.85, 0.5, 0.72, 0.88], letter: [0.85, 0.95, 1.1] },
  { name: 'STORM', sub: 'RAIN · 24°', ground: 'grass', soil: [0.22, 0.17, 0.13], tree: 'palm', key: [0.5, 0.56, 0.68], amb: [0.12, 0.14, 0.19], dir: [0.3, 0.8, 0.5], sun: 0, clouds: 7, cloudTint: [0.42, 0.45, 0.52], rain: 1, snow: 0, wet: 1, wind: 0.75, values: [0.95, 0.7, 0.88, 0.6, 0.78], letter: [0.8, 0.88, 1.05] },
];

// ——— Trees, built from strips and cards. Every vertex knows its tree's base, so trees grow from the ground. ———
function frondStrip(len, width, droop, segs = 8) {
  // A frond arches out and droops towards its tip.
  const pos = [], uv = [], hgt = [], idx = [];
  let x = 0, y = 0;
  for (let s = 0; s <= segs; s++) {
    const u = s / segs;
    if (s > 0) { const th = -droop * u * u; x += Math.cos(th) * len / segs; y += Math.sin(th) * len / segs; }
    const w = width * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.9)));
    pos.push(x, y, -w / 2, x, y, w / 2);
    uv.push(0, u, 1, u);
    hgt.push(u, u);
  }
  for (let s = 0; s < segs; s++) { const a = s * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  return { pos, uv, idx, hgt };
}
function addGeo(list, geo, base, tree, xform) {
  geo.applyMatrix4(xform);
  const n = geo.attributes.position.count;
  const b = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { b[k * 3] = base.x; b[k * 3 + 1] = base.y; b[k * 3 + 2] = base.z; }
  geo.setAttribute('aBase', new Float32BufferAttribute(b, 3));
  geo.setAttribute('aTree', new Float32BufferAttribute(new Float32Array(n).fill(tree), 1));
  if (!geo.attributes.aH) {
    const h = new Float32Array(n);
    for (let k = 0; k < n; k++) h[k] = clamp01((geo.attributes.position.getY(k) - base.y) / Math.max(xform.userH || 1, 1e-3));
    geo.setAttribute('aH', new Float32BufferAttribute(h, 1));
  }
  if (!geo.attributes.aUv) geo.setAttribute('aUv', new Float32BufferAttribute(geo.attributes.uv.array, 2));
  ['uv'].forEach((k) => geo.deleteAttribute(k));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  list.push(geo);
}
function stripGeo(s) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(s.pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(s.uv, 2));
  g.setIndex(s.idx);
  g.computeVertexNormals();
  return g;
}
const M = new Matrix4(), Q = new Quaternion(), E = new Euler(), S = new Vector3(1, 1, 1);
function palm(H, base, tree, r, leaves, trunks) {
  // A gently curved, tapering trunk, leaning a little away from the centre.
  const lean = (r() - 0.5) * 0.5, lean2 = (r() - 0.5) * 0.3;
  const pts = [0, 0.33, 0.66, 1].map((u) => new Vector3(Math.sin(u * 1.2) * lean * H * 0.35, u * H, Math.sin(u * 1.1) * lean2 * H * 0.3));
  const curve = new CatmullRomCurve3(pts);
  const tube = new TubeGeometry(curve, 10, H * 0.022, 6, false);
  const pos = tube.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const u = clamp01(pos.getY(k) / H);
    const c = curve.getPointAt(Math.min(0.999, u));
    const taper = 1.25 - u * 0.45;
    pos.setX(k, c.x + (pos.getX(k) - c.x) * taper); pos.setZ(k, c.z + (pos.getZ(k) - c.z) * taper);
  }
  const uvT = tube.attributes.uv;
  for (let k = 0; k < uvT.count; k++) uvT.setXY(k, uvT.getX(k), uvT.getY(k) * 3.0);
  const mT = new Matrix4().makeTranslation(base.x, base.y, base.z); mT.userH = H;
  addGeo(trunks, tube, base, tree, mT);
  const top = curve.getPointAt(1);
  const n = 11 + Math.floor(r() * 4);
  for (let f = 0; f < n; f++) {
    const len = H * (0.55 + r() * 0.2), width = len * 0.42;
    const s = frondStrip(len, width, 1.3 + r() * 0.8);
    const g = stripGeo(s);
    g.setAttribute('aH', new Float32BufferAttribute(new Float32Array(s.hgt.map((h) => 0.85 + h * 0.4)), 1));
    const yaw = (f / n) * Math.PI * 2 + r() * 0.4;
    const tilt = 0.15 + r() * 0.55;
    E.set(0, yaw, tilt, 'YXZ');
    Q.setFromEuler(E);
    M.compose(new Vector3(base.x + top.x, base.y + top.y, base.z + top.z), Q, S);
    M.userH = H;
    addGeo(leaves, g, base, tree, M.clone());
  }
}
// A fir from the Meshy model, scaled and turned so no two look alike.
function firModel(src, H, base, tree, r, leaves) {
  const g = src.clone();
  const s = H / 1.89;
  E.set(0, r() * Math.PI * 2, 0);
  Q.setFromEuler(E);
  M.compose(base, Q, new Vector3(s * (0.85 + r() * 0.3), s, s * (0.85 + r() * 0.3)));
  M.userH = H;
  addGeo(leaves, g, base, tree, M.clone());
}
function pine(H, base, tree, r, leaves, trunks) {
  const trunk = new TubeGeometry(new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0, H * 0.5, 0), new Vector3(0, H * 0.95, 0)]), 4, H * 0.035, 6, false);
  const mT = new Matrix4().makeTranslation(base.x, base.y, base.z); mT.userH = H;
  addGeo(trunks, trunk, base, tree, mT);
  // Tiers of needle whorls, wide at the bottom and small at the top, each drooping a little; crossed cards give
  // the silhouette from the side.
  const tiers = 7;
  for (let k = 0; k < tiers; k++) {
    const u = k / (tiers - 1);
    const w = H * (0.62 - u * 0.5);
    const y = H * (0.12 + u * 0.8);
    for (let c = 0; c < 2; c++) {
      const g = new PlaneGeometry(w, w, 2, 2);
      const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) { const d = Math.hypot(p.getX(v), p.getY(v)); p.setZ(v, -d * d / w * 0.6); }
      g.computeVertexNormals();
      g.setAttribute('aH', new Float32BufferAttribute(new Float32Array(p.count).fill(0.2 + u * 0.8), 1));
      E.set(-Math.PI / 2, 0, r() * Math.PI * 2 + c * 0.7, 'XYZ');
      Q.setFromEuler(E);
      M.compose(new Vector3(base.x, base.y + y + c * H * 0.035, base.z), Q, S);
      M.userH = H;
      addGeo(leaves, g, base, tree, M.clone());
    }
  }
  for (let c = 0; c < 3; c++) {
    const g = new PlaneGeometry(H * 0.62, H * 0.95, 1, 1);
    g.translate(0, H * 0.55, 0);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) { const yy = p.getY(v) / H; p.setX(v, p.getX(v) * (1.05 - yy) * 1.1); }
    g.setAttribute('aH', new Float32BufferAttribute(new Float32Array(p.count).map((_, v) => clamp01(p.getY(v) / H)), 1));
    E.set(0, (c / 3) * Math.PI + r() * 0.3, 0);
    Q.setFromEuler(E);
    M.compose(base, Q, S);
    M.userH = H;
    addGeo(leaves, g, base, tree, M.clone());
  }
}

// ——— Canvas UI: the table's cards, drawn crisp in code. ———
const FONT = '"DM Sans", system-ui, sans-serif';
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function cardBase(g, w, h, label) {
  g.clearRect(0, 0, w, h);
  roundRect(g, 6, 6, w - 12, h - 12, 34);
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, 'rgba(26,40,52,0.92)'); gr.addColorStop(1, 'rgba(10,16,22,0.92)');
  g.fillStyle = gr; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(110,210,255,0.55)'; g.stroke();
  g.fillStyle = 'rgba(160,220,255,0.75)'; g.font = `700 26px ${FONT}`;
  g.letterSpacing = '4px';
  g.fillText(label, 36, 58);
  g.letterSpacing = '0px';
}
function drawGauge(g, w, h, v) {
  cardBase(g, w, h, 'SIGNAL');
  const cx = w * 0.5, cy = h * 0.68, R = h * 0.36;
  g.lineCap = 'round';
  g.lineWidth = 18; g.strokeStyle = 'rgba(255,255,255,0.08)';
  g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.8, Math.PI * 2.2); g.stroke();
  g.strokeStyle = 'rgba(120,220,255,0.95)'; g.shadowColor = 'rgba(80,200,255,0.9)'; g.shadowBlur = 18;
  g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * v)); g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = '#fff'; g.font = `700 92px ${FONT}`; g.textAlign = 'center';
  g.fillText(String(Math.round(v * 100)), cx, cy + 30);
  g.textAlign = 'left';
}
function drawRadar(g, w, h, vals) {
  cardBase(g, w, h, 'INTEREST');
  const cx = w * 0.5, cy = h * 0.6, R = h * 0.3;
  const pt = (k, s) => { const a = -Math.PI / 2 + (k / 5) * Math.PI * 2; return [cx + Math.cos(a) * R * s, cy + Math.sin(a) * R * s]; };
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 2;
  [0.33, 0.66, 1].forEach((s) => { g.beginPath(); for (let k = 0; k <= 5; k++) { const [x, y] = pt(k % 5, s); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); });
  g.beginPath(); vals.forEach((v, k) => { const [x, y] = pt(k, v); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
  g.fillStyle = 'rgba(90,200,255,0.32)'; g.fill();
  g.strokeStyle = 'rgba(140,225,255,1)'; g.lineWidth = 4; g.stroke();
  g.fillStyle = 'rgba(200,235,255,0.7)'; g.font = `700 20px ${FONT}`; g.textAlign = 'center';
  ['PRICE', 'SPEED', 'SCALE', 'TRUST', 'FIT'].forEach((l, k) => { const [x, y] = pt(k, 1.28); g.fillText(l, x, y + 7); });
  g.textAlign = 'left';
}
function drawCount(g, w, h, n, flash) {
  cardBase(g, w, h, 'CHOICES LOGGED');
  g.fillStyle = flash > 0 ? `rgba(${200 + 55 * flash},${240},255,1)` : '#fff';
  g.font = `700 118px ${FONT}`;
  g.fillText(String(n).padStart(2, '0'), 36, h * 0.62);
  for (let k = 0; k < 12; k++) {
    g.fillStyle = k < (n % 12 || (n ? 12 : 0)) ? 'rgba(120,220,255,0.95)' : 'rgba(255,255,255,0.1)';
    roundRect(g, 36 + k * ((w - 72) / 12), h * 0.74, (w - 72) / 12 - 8, 26, 6); g.fill();
  }
}
function drawBar(g, w, h, active, press) {
  g.clearRect(0, 0, w, h);
  roundRect(g, 4, 4, w - 8, h - 8, (h - 8) / 2);
  g.fillStyle = 'rgba(14,20,26,0.92)'; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(110,210,255,0.4)'; g.stroke();
  const icons = ['dots', 'check', 'next'];
  icons.forEach((ic, k) => {
    const cx = w * (0.2 + k * 0.3), cy = h / 2, R = h * 0.32 * (k === active ? 1 - press * 0.12 : 1);
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fillStyle = k === active ? `rgba(130,225,255,${0.35 + press * 0.55})` : 'rgba(255,255,255,0.08)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = k === active ? 'rgba(170,235,255,1)' : 'rgba(255,255,255,0.3)'; g.stroke();
    if (k === active && press > 0) { g.beginPath(); g.arc(cx, cy, R * (1.2 + (1 - press) * 0.7), 0, Math.PI * 2); g.strokeStyle = `rgba(150,230,255,${press * 0.8})`; g.stroke(); }
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
    if (ic === 'dots') [-1, 0, 1].forEach((d) => { g.beginPath(); g.arc(cx + d * R * 0.38, cy, R * 0.1, 0, Math.PI * 2); g.fill(); });
    if (ic === 'check') { g.beginPath(); g.moveTo(cx - R * 0.4, cy); g.lineTo(cx - R * 0.08, cy + R * 0.3); g.lineTo(cx + R * 0.42, cy - R * 0.3); g.stroke(); }
    if (ic === 'next') [-0.2, 0.18].forEach((d) => { g.beginPath(); g.moveTo(cx + (d - 0.14) * R, cy - R * 0.3); g.lineTo(cx + (d + 0.14) * R, cy); g.lineTo(cx + (d - 0.14) * R, cy + R * 0.3); g.stroke(); });
  });
}
function drawTitle(g, w, h, wd, idx) {
  g.clearRect(0, 0, w, h);
  g.textAlign = 'center';
  g.fillStyle = 'rgba(190,235,255,0.85)'; g.font = `700 34px ${FONT}`; g.letterSpacing = '8px';
  g.fillText(`WORLD ${String(idx + 1).padStart(2, '0')} / 03   ·   ${wd.sub}`, w / 2, h * 0.86);
  g.letterSpacing = '-2px';
  g.font = `700 150px ${FONT}`;
  g.shadowColor = 'rgba(120,210,255,0.8)'; g.shadowBlur = 24;
  g.fillStyle = '#ffffff';
  g.fillText(wd.name, w / 2, h * 0.58);
  g.shadowBlur = 0; g.letterSpacing = '0px'; g.textAlign = 'left';
}
function glowTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => r.addColorStop(o, col));
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export async function createHolo(ctx) {
  const letters = await getBase();
  const loader = new TextureLoader();
  const load = async (n, wrap = RepeatWrapping) => { const t = await loader.loadAsync(`/hero/tex/holo/${n}.webp`); t.wrapS = t.wrapT = wrap; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; };
  const [frondT, pineT, cloudT, grassT, snowT, palmBarkT, pineBarkT, woodT] = await Promise.all([
    load('frond', ClampToEdgeWrapping), load('pine', ClampToEdgeWrapping), load('cloud', ClampToEdgeWrapping), load('grass'), load('snow'),
    load('palmbark'), load('pinebark'), loader.loadAsync('/hero/tex/plywood.webp'),
  ]);
  // Textures are sampled as raw colour (the hero renders in linear space with no tone mapping).
  [frondT, pineT, cloudT, grassT, snowT, palmBarkT, pineBarkT].forEach((t) => { t.colorSpace = ''; });
  woodT.wrapS = woodT.wrapT = RepeatWrapping;
  if (document.fonts?.load) await document.fonts.load(`700 40px "DM Sans"`).catch(() => {});

  // ——— Letters ———
  const root = new Object3D();
  const glitchU = { value: 0 };
  const LU = {
    uPrint: { value: new Array(MAX_LETTERS).fill(1.2) }, uHalf: { value: new Array(MAX_LETTERS).fill(1) },
    uGlow: { value: new Array(MAX_LETTERS).fill(0) }, uFace: { value: new Array(MAX_LETTERS).fill(1) },
    uKey: { value: new Color(1, 1, 1) }, uWarm: { value: 0 }, uGlitch: glitchU, uDepth: { value: 0.32 * letters[0].size }, uBacking: { value: 0.5 },
  };
  const letterMat = new ShaderMaterial({ vertexShader: LETTER_VERT, fragmentShader: LETTER_FRAG, uniforms: { ...ctx.shared, ...LU }, transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending });
  const haloMat = new ShaderMaterial({ vertexShader: LETTER_VERT, fragmentShader: HALO_FRAG, uniforms: { ...LU }, transparent: true, depthWrite: false });
  const lineMats = [];
  const items = letters.map((l) => {
    LU.uHalf.value[l.index] = l.half;
    const geo = new ExtrudeGeometry(l.shapes, { depth: 0.32 * l.size, curveSegments: 6, bevelEnabled: false });
    geo.translate(0, 0, -0.16 * l.size);
    geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(l.index), 1));
    const mesh = new Mesh(geo, letterMat);
    const halo = new Mesh(geo, haloMat);
    halo.scale.set(1.1, 1.12, 1); halo.position.z = -0.3 * l.size; halo.renderOrder = -1;
    // The wireframe the letter drops to as the scene leaves.
    const seg = [];
    l.contours(8).forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) seg.push(pts[i].x, pts[i].y, 0.16 * l.size, pts[i + 1].x, pts[i + 1].y, 0.16 * l.size); });
    const lm = new LineMaterial({ color: 0xbfeaff, linewidth: 1.6, transparent: true, opacity: 0, depthWrite: false });
    lm.resolution.copy(ctx.lineRes); lineMats.push(lm);
    const outline = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), lm);
    outline.visible = false;
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(halo, mesh, outline);
    root.add(holder);
    return { holder, mesh, halo, outline, lm, letter: l, half: l.half, pivot: l.pivot, glow: 0 };
  });

  // The projection beam, behind the letters: they are made of this light.
  const beamU = { uAmt: { value: 1 }, uGlitch: glitchU };
  const beam = new Mesh(new PlaneGeometry(1, 1).translate(0, 0.5, 0), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...ctx.shared, ...beamU } }));
  beam.renderOrder = -3;
  beam.frustumCulled = false;
  root.add(beam);
  const wordCx = [0, 1, 2].map((w) => { const ls = letters.filter((l) => l.word === w); return ls.reduce((a, l) => a + l.pivot[0], 0) / ls.length; });
  const topY = Math.max(...letters.map((l) => l.pivot[1] + l.half));

  // ——— World ———
  const world = new Object3D();
  world.visible = false;
  ctx.bgScene.add(world);
  const W = { uKeyCol: { value: new Color(1, 1, 1) }, uAmb: { value: new Color(0.2, 0.22, 0.28) }, uKeyDir: { value: new Vector3(-0.6, 0.75, 0.35) }, uWire: { value: 0 }, uFade: { value: 1 }, uVis: { value: 1 }, uGlitch: glitchU };
  const blueU = { value: 0 };
  const table = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: TABLE_VERT, fragmentShader: TABLE_FRAG, transparent: true, depthWrite: false, uniforms: { ...ctx.shared, uKeyCol: W.uKeyCol, uFade: W.uFade, uWire: W.uWire, uPool: { value: [0, 0] }, uSize: { value: [1, 1] }, uBlue: blueU } }));
  table.rotation.x = -Math.PI / 2;
  table.renderOrder = -8;
  const desk = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: TABLE_VERT, fragmentShader: DESK_FRAG, transparent: true, depthWrite: false, uniforms: { uTex: { value: woodT }, uFade: W.uFade } }));
  desk.rotation.x = -Math.PI / 2;
  desk.renderOrder = -9;
  world.add(desk, table);

  // The plinth: a slab of dark glass with lit edges and a chevron strip along its front.
  const plinth = new Object3D();
  world.add(plinth);
  const faceU = { uSweep: { value: -1 }, uFade: W.uFade, uW: { value: 6 }, uBlue: blueU };
  const face = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: FACE_FRAG, transparent: true, uniforms: faceU }));
  plinth.add(face);
  const edgeMat = new LineMaterial({ color: 0x8fdcff, linewidth: 1.4, transparent: true, opacity: 0.8, depthWrite: false });
  lineMats.push(edgeMat);
  const edges = new LineSegments2(new LineSegmentsGeometry(), edgeMat);
  plinth.add(edges);

  // Ground tiles.
  // Square tiles, an even number each way, so the tile grid can line up with the blueprint's grid.
  const COLS = ctx.coarse ? 10 : 14, MAX_ROWS = 12;
  let ROWS = 8;
  const groundU = { uGround: { value: grassT }, uSoil: { value: new Color(0.36, 0.25, 0.16) }, uTrees: { value: Array.from({ length: MAX_TREES }, () => new Vector4()) }, uWet: { value: 0 }, uScale: { value: 1 }, uOrigin: { value: [0, 0] }, uWipe: { value: 1 }, uWipeW: { value: 0.25 }, uGain: { value: 1 }, uPW: { value: 1 }, uBlueLine: { value: 0 } };
  const tileMat = new ShaderMaterial({ vertexShader: TILE_VERT, fragmentShader: TILE_FRAG, transparent: true, uniforms: { ...ctx.shared, ...W, ...groundU } });
  const tiles = new InstancedMesh(new BoxGeometry(1, 1, 1), tileMat, COLS * MAX_ROWS);
  tiles.frustumCulled = false;
  world.add(tiles);
  let tileInfo = [];
  function makeTiles() {
    tileInfo = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) tileInfo.push({ c, r, rand: Math.sin(c * 12.9 + r * 78.2) * 0.5 + 0.5, seed: Math.abs(Math.sin(c * 3.1 + r * 5.7)) * 97 });
    tiles.count = tileInfo.length;
  }

  // Trees: one merged mesh per world for leaves and one for trunks.
  const treeU = { uGrow: { value: new Array(MAX_TREES).fill(1) }, uWind: { value: 0.1 } };
  const mkTreeMat = (tex, tint, cut) => new ShaderMaterial({ vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, side: DoubleSide, transparent: true, uniforms: { ...ctx.shared, ...W, ...treeU, uTex: { value: tex }, uTint: { value: new Color(...tint) }, uCut: { value: cut } } });
  const leafMats = { palm: mkTreeMat(frondT, [1, 1, 1], 0.5), pine: mkTreeMat(pineT, [0.85, 0.95, 0.9], 0.5) };
  // The fir model, if it loads; otherwise the alpine world falls back to drawn firs.
  let fir = null;
  try {
    const gltf = await new GLTFLoader().loadAsync('/hero/objects/holo/fir.glb');
    gltf.scene.traverse((o) => { if (o.isMesh && !fir) fir = { geo: o.geometry, map: o.material.map }; });
    if (fir) { fir.map.colorSpace = ''; leafMats.fir = mkTreeMat(fir.map, [1, 1, 1], 0); }
  } catch { fir = null; }
  const barkMats = { palm: mkTreeMat(palmBarkT, [0.8, 0.74, 0.68], 0), pine: mkTreeMat(pineBarkT, [0.7, 0.6, 0.55], 0) };
  const worldObjs = WORLDS.map(() => ({ leaves: null, trunks: null, trees: [] }));

  // Sky: a sun, clouds, rain and snow.
  const sunT = glowTexture([[0, 'rgba(255,252,235,1)'], [0.12, 'rgba(255,236,180,0.95)'], [0.35, 'rgba(255,190,110,0.3)'], [1, 'rgba(255,150,80,0)']]);
  const sun = new Sprite(new SpriteMaterial({ map: sunT, blending: AdditiveBlending, depthWrite: false, transparent: true }));
  const halo = new Sprite(new SpriteMaterial({ map: sunT, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }));
  world.add(halo, sun);
  const clouds = Array.from({ length: 8 }, (_, k) => {
    const s = new Sprite(new SpriteMaterial({ map: cloudT, depthWrite: false, transparent: true }));
    s.material.rotation = (k % 2 ? 1 : -1) * 0.1 * k;
    world.add(s);
    return { s, k, seed: Math.sin(k * 9.1) * 0.5 + 0.5 };
  });
  const RAIN = ctx.coarse ? 420 : 900;
  const rainPos = new Float32Array(RAIN * 6), rainEnd = new Float32Array(RAIN * 2);
  const rr = rng(7);
  for (let k = 0; k < RAIN; k++) { const x = rr(), y = rr(), z = rr(); rainPos.set([x, y, z, x, y, z], k * 6); rainEnd[k * 2] = 0; rainEnd[k * 2 + 1] = 1; }
  const rainGeo = new BufferGeometry();
  rainGeo.setAttribute('position', new BufferAttribute(rainPos, 3));
  rainGeo.setAttribute('aEnd', new BufferAttribute(rainEnd, 1));
  const weatherU = { uBox: { value: new Vector3(1, 1, 1) }, uCentre: { value: new Vector3() } };
  const rainMat = new ShaderMaterial({ vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, uniforms: { ...ctx.shared, ...weatherU, uLen: { value: 0.3 }, uAmt: { value: 0 } } });
  const rain = new LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  const SNOW = ctx.coarse ? 220 : 420;
  const snowPos = new Float32Array(SNOW * 3);
  for (let k = 0; k < SNOW * 3; k++) snowPos[k] = rr();
  const snowGeo = new BufferGeometry();
  snowGeo.setAttribute('position', new BufferAttribute(snowPos, 3));
  const snowMat = new ShaderMaterial({ vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthWrite: false, uniforms: { ...ctx.shared, ...weatherU, uSize: { value: 1 }, uAmt: { value: 0 } } });
  const snow = new Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  world.add(rain, snow);

  // Table UI: cards lying on the glass, a control bar, and the world's title.
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new CanvasTexture(c); t.colorSpace = ''; t.minFilter = LinearFilter; t.anisotropy = 8; return { c, g: c.getContext('2d'), t, w, h }; };
  const cards = { gauge: mkCanvas(512, 384), radar: mkCanvas(512, 384), count: mkCanvas(512, 384) };
  const rounded = (w, h, r) => {
    const sh = new Shape();
    sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2); sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    sh.lineTo(w / 2, h / 2 - r); sh.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); sh.lineTo(-w / 2 + r, h / 2);
    sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); sh.lineTo(-w / 2, -h / 2 + r); sh.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return sh;
  };
  const uiMat = (base, rim, glow = 0) => new ShaderMaterial({ vertexShader: UI_VERT, fragmentShader: UI_FRAG, transparent: true, uniforms: { uBase: { value: new Color(...base) }, uRim: { value: new Color(...rim) }, uKeyCol: W.uKeyCol, uKeyDir: W.uKeyDir, uFade: W.uFade, uGlow: { value: glow } } });
  const slabMat = uiMat([0.05, 0.07, 0.09], [0.4, 0.8, 1.0]);
  const glowT = glowTexture([[0, 'rgba(110,210,255,0.55)'], [0.5, 'rgba(80,180,255,0.15)'], [1, 'rgba(60,160,255,0)']]);
  const uiParts = [];
  // A card: a bevelled slab of smoked glass standing slightly proud of the table, its screen inset in the top,
  // and a pool of its own light spilling onto the glass below.
  const cardMeshes = {};
  Object.entries(cards).forEach(([k, cv]) => {
    const h = cv.h / cv.w, d = 0.05;
    const g = new Object3D();
    const slab = new Mesh(new ExtrudeGeometry(rounded(1.04, h + 0.04, 0.07), { depth: d, bevelEnabled: true, bevelThickness: d * 0.5, bevelSize: 0.02, bevelSegments: 3, curveSegments: 6 }).rotateX(-Math.PI / 2), slabMat);
    slab.position.y = 0.035;
    const screen = new Mesh(new PlaneGeometry(1, h).rotateX(-Math.PI / 2), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: CARD_FRAG, transparent: true, depthWrite: false, uniforms: { uTex: { value: cv.t }, uFade: W.uFade, uIn: { value: 1 } } }));
    screen.position.y = 0.035 + d + d * 0.5 + 0.004;
    const pool = new Mesh(new PlaneGeometry(1.7, h * 1.9).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.5 }));
    pool.position.y = 0.002;
    g.add(pool, slab, screen);
    world.add(g);
    cardMeshes[k] = g;
    uiParts.push(pool);
  });
  // The control bar: a capsule of glass with three real push buttons. The lit one presses on every choice.
  const bar = new Object3D();
  const barBase = new Mesh(new ExtrudeGeometry(rounded(1, 0.26, 0.13), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 10 }).rotateX(-Math.PI / 2), slabMat);
  barBase.position.y = 0.03;
  bar.add(barBase);
  const btnProfile = [[0, 0], [0.085, 0], [0.088, 0.02], [0.086, 0.045], [0.07, 0.058], [0, 0.06]].map(([x, y]) => new Vector2(x, y));
  const btnGeo = new LatheGeometry(btnProfile, 32);
  const icon = (draw) => { const cv = mkCanvas(128, 128); cv.g.strokeStyle = cv.g.fillStyle = '#fff'; cv.g.lineWidth = 9; cv.g.lineCap = cv.g.lineJoin = 'round'; draw(cv.g); cv.t.needsUpdate = true; return cv.t; };
  const icons = [
    icon((g) => [-1, 0, 1].forEach((d) => { g.beginPath(); g.arc(64 + d * 24, 64, 7, 0, Math.PI * 2); g.fill(); })),
    icon((g) => { g.beginPath(); g.moveTo(40, 66); g.lineTo(58, 84); g.lineTo(90, 46); g.stroke(); }),
    icon((g) => [-12, 14].forEach((d) => { g.beginPath(); g.moveTo(52 + d, 42); g.lineTo(74 + d, 64); g.lineTo(52 + d, 86); g.stroke(); })),
  ];
  const buttons = [-0.3, 0, 0.3].map((x, k) => {
    const m = uiMat(k === 2 ? [0.12, 0.3, 0.38] : [0.08, 0.1, 0.12], [0.5, 0.88, 1.0], k === 2 ? 0.6 : 0);
    const b = new Mesh(btnGeo, m);
    const top = new Mesh(new PlaneGeometry(0.11, 0.11).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: icons[k], transparent: true, depthWrite: false, opacity: 0.9 }));
    top.position.y = 0.062;
    const ring = new Mesh(new PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 }));
    ring.position.y = 0.065;
    const holder = new Object3D();
    holder.position.set(x, 0.09, 0);
    holder.add(b, top);
    bar.add(holder, ring);
    ring.position.x = x;
    return { holder, ring, mat: m };
  });
  world.add(bar);
  cardMeshes.bar = bar;
  const title = mkCanvas(1024, 256);
  const titleSprites = [0, 1, 2].map((k) => {
    const s = new Sprite(new SpriteMaterial({ map: title.t, depthWrite: false, depthTest: false, transparent: true, opacity: k ? 0 : 1 }));
    s.renderOrder = 5 - k;
    world.add(s);
    return s;
  });

  // ——— Layout ———
  const L = { ty: 0, pw: 1, pd: 1, ph: 0.2, cz: 0, unit: 1 };
  function layout() {
    const { dist, tanV, aspect } = ctx.view;
    const hh = dist * tanV, hw = hh * aspect;
    const narrow = aspect < 0.9;
    L.unit = Math.min(hw, hh * 1.4);
    L.ty = -hh * (narrow ? 0.62 : 0.72);
    L.pw = narrow ? hw * 1.7 : Math.min(hw * 1.45, hh * 2.4);
    L.pd = narrow ? hw * 1.15 : hh * 0.95;
    ROWS = Math.max(4, Math.min(MAX_ROWS, 2 * Math.round(L.pd / (L.pw / COLS) / 2)));
    L.pd = ROWS * (L.pw / COLS);
    makeTiles();
    L.ph = L.pd * 0.09;
    L.cz = -L.pd * (narrow ? 0.55 : 0.45);
    // The beam rises from about the plinth's top edge on screen up past the headline.
    const by = -ctx.view.gy - hh * (narrow ? 0.42 : 0.5);
    beam.position.set(0, by, -1.4);
    beam.scale.set(narrow ? hw * 2.2 : 13.5, topY + 0.9 - by, 1);
    table.scale.set(hw * 7, hh * 9, 1); table.position.set(0, L.ty, -hh * 2.5);
    table.material.uniforms.uPool.value = [0, L.cz]; table.material.uniforms.uSize.value = [L.pw * 0.8, L.pd * 0.9];
    desk.scale.set(hw * 9, hh * 9, 1); desk.position.set(0, L.ty - 0.02, hh * 1.5);
    plinth.position.set(0, L.ty, L.cz);
    face.scale.set(L.pw, L.ph, 1); face.position.set(0, L.ph / 2, L.pd / 2 + 0.001);
    faceU.uW.value = L.pw / L.ph * 0.15;
    const x = L.pw / 2, z = L.pd / 2, y = L.ph;
    const seg = [];
    const box = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]];
    for (let k = 0; k < 4; k++) {
      const a = box[k], b = box[(k + 1) % 4];
      seg.push(...a, ...b, a[0], y, a[2], b[0], y, b[2], a[0], 0, a[2], a[0], y, a[2]);
    }
    edges.geometry.dispose();
    edges.geometry = new LineSegmentsGeometry().setPositions(seg);
    groundU.uScale.value = L.pd * 0.5; groundU.uOrigin.value = [0, L.cz]; groundU.uPW.value = L.pw * 1.02;
    weatherU.uBox.value.set(L.pw * 0.95, L.pd * 1.1, L.pd * 0.95);
    weatherU.uCentre.value.set(0, L.ty + L.ph, L.cz);
    snowMat.uniforms.uSize.value = L.unit * 0.5;
    rainMat.uniforms.uLen.value = L.pd * 0.1;
    // Cards: the gauge and the counter on the left, the radar on the right, the control bar in front.
    const cw = narrow ? hw * 0.62 : L.pw * 0.2;
    const place = (m, px, pz, w, yaw) => { m.scale.setScalar(w); m.position.set(px, L.ty, pz); m.rotation.set(0, yaw, 0); };
    const front = L.cz + L.pd / 2;
    if (narrow) {
      // On a phone only the counter and the control bar fit around the plinth.
      cardMeshes.gauge.visible = cardMeshes.radar.visible = cardMeshes.bar.visible = false;
      place(cardMeshes.count, -hw * 0.6, L.cz - L.pd * 0.3, cw * 0.8, -0.05);
      place(cardMeshes.bar, 0, front + L.pd * 0.95, hw * 0.9, 0);
    } else {
      cardMeshes.gauge.visible = cardMeshes.radar.visible = cardMeshes.bar.visible = true;
      place(cardMeshes.gauge, -L.pw * 0.62, front - L.pd * 0.05, cw, -0.12);
      place(cardMeshes.count, -L.pw * 0.66, L.cz - L.pd * 0.42, cw, -0.08);
      place(cardMeshes.radar, L.pw * 0.62, front - L.pd * 0.05, cw, 0.12);
      place(cardMeshes.bar, 0, front + L.pd * 0.4, L.pw * 0.3, 0);
    }
    buildTrees();
  }

  // Trees for every world, scattered around the edges of the plinth so they frame the words.
  function buildTrees() {
    WORLDS.forEach((wd, wi) => {
      const o = worldObjs[wi];
      if (o.leaves) { world.remove(o.leaves, o.trunks); o.leaves.geometry.dispose(); o.trunks.geometry.dispose(); }
      const r = rng(31 + wi * 17);
      const leaves = [], trunks = [];
      const trees = [];
      const count = wd.tree === 'pine' ? 16 : 11;
      let guard = 0;
      while (trees.length < count && guard++ < 400) {
        const u = r() * 2 - 1, v = r() * 2 - 1;
        // Leave the middle front open; bunch towards the sides and the back.
        const side = Math.abs(u);
        if (side < 0.4 && v > -0.3) continue;
        const px = u * L.pw * 0.46, pz = L.cz + v * L.pd * 0.42;
        if (trees.some((t) => Math.hypot(t.x - px, t.z - pz) < L.pd * 0.13)) continue;
        const H = L.pd * (wd.tree === 'pine' ? 0.4 + r() * 0.32 : 0.5 + r() * 0.28) * (1 - 0.25 * (1 - side));
        trees.push({ x: px, z: pz, H, order: (u + 1) * 0.5 + r() * 0.25 });
      }
      trees.forEach((t, k) => {
        const base = new Vector3(t.x, L.ty + L.ph + L.pd * 0.035, t.z);
        if (wd.tree === 'pine' && fir) firModel(fir.geo, t.H, base, k, r, leaves);
        else (wd.tree === 'pine' ? pine : palm)(t.H, base, k, r, leaves, trunks);
      });
      o.trees = trees;
      o.leaves = new Mesh(mergeGeometries(leaves.map(clean)), wd.tree === 'pine' && fir ? leafMats.fir : leafMats[wd.tree]);
      o.trunks = new Mesh(trunks.length ? mergeGeometries(trunks.map(clean)) : new BufferGeometry(), barkMats[wd.tree]);
      [o.leaves, o.trunks].forEach((m) => { m.frustumCulled = false; m.visible = false; world.add(m); });
    });
  }
  const clean = (g) => {
    const out = g.index ? g.toNonIndexed() : g;
    ['position', 'normal', 'aBase', 'aTree', 'aH', 'aUv'].forEach((k) => { if (!out.attributes[k]) throw new Error(`tree attr ${k}`); });
    Object.keys(out.attributes).forEach((k) => { if (!['position', 'normal', 'aBase', 'aTree', 'aH', 'aUv'].includes(k)) out.deleteAttribute(k); });
    return out;
  };

  // ——— World state: which world is shown and how far it has built or broken. ———
  const st = { world: 0, build: 1, brk: 0, count: 3, press: 0, holdAt: 0, wire: 0, gaugeV: 0.82, gaugeFrom: 0.82, radar: WORLDS[0].values.slice(), radarFrom: WORLDS[0].values.slice(), lastUi: '' };
  const m4 = new Matrix4(), q4 = new Quaternion(), e4 = new Euler(), p4 = new Vector3(), s4 = new Vector3();
  const flash = { v: 0, next: 0 };
  function applyWorld(time) {
    const wd = WORLDS[st.world];
    const o = worldObjs[st.world];
    worldObjs.forEach((w, k) => { const on = k === st.world && !w.hideAt; w.leaves.visible = on; w.trunks.visible = on; });
    const b = st.build, k = st.brk;
    // Light.
    const lightIn = ease(clamp01((b - 0.1) / 0.5));
    const fl = wd.rain ? flash.v : 0;
    W.uKeyCol.value.setRGB(...wd.key).multiplyScalar(0.35 + 0.65 * lightIn).addScalar(fl * 0.9);
    W.uAmb.value.setRGB(...wd.amb).addScalar(fl * 0.25);
    W.uKeyDir.value.set(...wd.dir);
    LU.uKey.value.setRGB(...wd.letter).lerp(new Color(1, 1, 1), 1 - lightIn).addScalar(fl * 0.4);
    groundU.uGround.value = wd.ground === 'snow' ? snowT : grassT;
    groundU.uSoil.value.setRGB(...wd.soil);
    groundU.uWet.value = wd.wet;
    groundU.uGain.value = wd.ground === 'snow' ? 0.55 : 0;
    treeU.uWind.value = wd.wind;
    // Over bright snow the letters need a stronger dark backing to read.
    LU.uBacking.value = wd.snow ? 0.74 : 0.5;
    leafMats.palm.uniforms.uTint.value.setScalar(wd.wet ? 0.6 : 1);
    // Tiles flicker on, sweeping in from the left like a projection finding its focus.
    const dropT = clamp01(b / 0.42);
    groundU.uWipe.value = clamp01((b - 0.22) / 0.3);
    const tw = L.pw / COLS, td = L.pd / ROWS;
    const fslot = Math.floor(time * 24);
    tileInfo.forEach((ti, n) => {
      const x = -L.pw / 2 + (ti.c + 0.5) * tw, z = L.cz - L.pd / 2 + (ti.r + 0.5) * td;
      const order = ti.c / COLS * 0.7 + ti.rand * 0.3;
      const u = clamp01((dropT - order * 0.6) / 0.4);
      const flick = u > 0 && (u > 0.35 || Math.sin(ti.seed * 13.7 + fslot * 2.3) > 0);
      const sc = flick ? 1 : 0.0001;
      s4.set(tw * 1.002 * sc, L.pd * 0.035 * sc, td * 1.002 * sc);
      p4.set(x, L.ty + L.ph + L.pd * 0.035 / 2, z);
      q4.identity();
      m4.compose(p4, q4, s4);
      tiles.setMatrixAt(n, m4);
    });
    tiles.instanceMatrix.needsUpdate = true;
    // Breaking: the whole world flickers in strips and dissolves; the letters flicker with it.
    W.uVis.value = 1 - ease(clamp01((k - 0.12) / 0.88));
    const buildGlitch = b < 1 ? Math.max(0, 1 - b / 0.12) * 0.6 : 0;
    glitchU.value = Math.max(Math.sin(Math.PI * k) * 0.9, buildGlitch, st.outGlitch || 0);
    // Trees grow one after another with a little overshoot, and shrink back into the ground on the break.
    const grow = treeU.uGrow.value;
    grow.fill(0);
    o.trees.forEach((t, n) => {
      const g = clamp01((b - 0.36 - t.order * 0.22) / 0.3);
      grow[n] = Math.max(0.0001, back(g));
      groundU.uTrees.value[n].set(t.x, t.z, t.H * 0.32, grow[n] > 0.01 ? Math.min(1, grow[n]) * (0.4 + 0.6 * lightIn) * W.uVis.value : 0);
    });
    for (let n = o.trees.length; n < MAX_TREES; n++) groundU.uTrees.value[n].set(0, 0, 1, 0);
    // Sky.
    const strip = 1 - (glitchU.value > 0.2 && Math.sin(time * 90) > 0.3 ? 0.6 : 0);
    const sunIn = wd.sun ? ease(clamp01((b - 0.6) / 0.25)) * W.uVis.value * strip : 0;
    const sp = new Vector3(-L.pw * 0.3, L.ty + L.pd * 0.95, L.cz - L.pd * 0.7);
    sun.position.copy(sp); halo.position.copy(sp);
    sun.scale.setScalar(L.pd * 0.42 * (0.6 + 0.4 * sunIn)); halo.scale.setScalar(L.pd * 1.6 * (0.5 + 0.5 * sunIn));
    sun.material.opacity = sunIn; halo.material.opacity = sunIn * 0.35 * W.uFade.value;
    sun.visible = halo.visible = sunIn > 0.01 && W.uWire.value < 0.5;
    clouds.forEach((c, n) => {
      const on = n < wd.clouds;
      const cin = on ? ease(clamp01((b - 0.66 - n * 0.03) / 0.22)) * W.uVis.value * (glitchU.value > 0.2 && Math.sin(time * 70 + n * 2) > 0.4 ? 0.3 : 1) : 0;
      c.s.visible = cin > 0.01 && W.uWire.value < 0.5;
      if (!c.s.visible) return;
      const spread = wd.rain ? 0.95 : 0.8;
      const u = ((n * 0.618 + c.seed * 0.3) % 1) * 2 - 1;
      const drift = Math.sin(time * 0.05 + n) * L.pw * 0.03;
      const hgt = (wd.rain ? 0.85 : 0.98 + c.seed * 0.16) * (ctx.view.narrow ? 0.62 : 1);
      c.s.position.set(u * L.pw * 0.5 * spread + drift, L.ty + L.pd * hgt, L.cz - L.pd * (0.45 + c.seed * 0.4));
      const sz = L.pd * (wd.rain ? 0.55 : 0.34) * (0.75 + c.seed * 0.5) * (0.7 + 0.3 * cin);
      c.s.scale.set(sz * 1.5, sz, 1);
      const tint = wd.cloudTint;
      const lit = 0.85 + fl * 0.6;
      c.s.material.color.setRGB(tint[0] * lit, tint[1] * lit, tint[2] * lit);
      c.s.material.opacity = cin * (wd.rain ? 0.95 : 0.88) * W.uFade.value;
    });
    const wIn = ease(clamp01((b - 0.82) / 0.18)) * W.uVis.value * (1 - W.uWire.value);
    rainMat.uniforms.uAmt.value = wd.rain * wIn * W.uFade.value;
    snowMat.uniforms.uAmt.value = wd.snow * wIn * W.uFade.value;
    rain.visible = wd.rain > 0 && wIn > 0.01;
    snow.visible = wd.snow > 0 && wIn > 0.01;
    // Chevrons sweep along the plinth while it builds.
    faceU.uSweep.value = b < 1 ? lerp(-0.2, 1.2, clamp01(b / 0.85)) : -1;
    // The world's name settles in quietly under the plinth and flickers out with the world.
    const tin = ease(clamp01((b - 0.55) / 0.3));
    const tp = new Vector3(0, L.ty + L.ph * 0.5 + (1 - tin) * L.pd * 0.02, L.cz + L.pd * (ctx.view.narrow ? 0.74 : 0.6));
    const titleW = L.pd * (ctx.view.narrow ? 0.9 : 0.46);
    titleSprites.forEach((s, n) => {
      s.position.copy(tp);
      s.scale.set(titleW, titleW / 4, 1);
      s.material.opacity = (n ? 0 : 0.85) * tin * W.uVis.value * strip * W.uFade.value * (1 - W.uWire.value);
      s.visible = s.material.opacity > 0.01;
    });
    // The lit button sinks as the choice is made and a ring of light spreads from it.
    buttons.forEach((bt, n) => {
      const p = n === 2 ? st.press : 0;
      bt.holder.position.y = 0.09 - p * 0.035;
      bt.mat.uniforms.uGlow.value = n === 2 ? 0.6 + p * 0.8 : 0;
      bt.ring.material.opacity = n === 2 ? (0.25 + p * 0.75) * W.uFade.value : 0;
      bt.ring.scale.setScalar(1 + p * 0.6);
    });
    uiParts.forEach((pl) => { pl.material.opacity = 0.5 * W.uFade.value; });
    // Cards: gauge and radar ease to the world's values; the counter flashes as a choice is logged.
    const ui = `${st.world}|${b.toFixed(2)}|${k.toFixed(2)}|${st.count}|${st.press.toFixed(2)}`;
    if (ui !== st.lastUi) {
      st.lastUi = ui;
      const e = ease(clamp01((b - 0.2) / 0.6));
      drawGauge(cards.gauge.g, cards.gauge.w, cards.gauge.h, lerp(st.gaugeFrom, wd.values[0], e));
      drawRadar(cards.radar.g, cards.radar.w, cards.radar.h, st.radarFrom.map((v, n) => lerp(v, wd.values[n], e)));
      drawCount(cards.count.g, cards.count.w, cards.count.h, st.count, st.press);
      drawTitle(title.g, title.w, title.h, wd, st.world);
      Object.values(cards).forEach((c) => { c.t.needsUpdate = true; });
      title.t.needsUpdate = true;
    }
  }
  function stepHold(sec) {
    // Two choices while the scene holds: at 0.4 s and again once the second world has settled.
    const plan = [0.35, 0.35 + BREAK + BUILD + 0.5];
    let world = st.base, build = 1, brk = 0, press = 0, count = st.baseCount;
    plan.forEach((at, n) => {
      const s = sec - at;
      if (s < 0) return;
      press = s < 0.5 ? Math.sin(clamp01(s / 0.5) * Math.PI) : press;
      if (s < BREAK) { brk = s / BREAK; build = 1; count = st.baseCount + n + 1; return; }
      world = (st.base + n + 1) % WORLDS.length; brk = 0; build = clamp01((s - BREAK) / BUILD); count = st.baseCount + n + 1;
    });
    if (world !== st.world) { const prev = WORLDS[st.world]; st.gaugeFrom = prev.values[0]; st.radarFrom = prev.values.slice(); }
    st.world = world; st.build = build; st.brk = brk; st.press = press; st.count = count;
  }

  let sceneAt = -1e9, holdStart = 0, debug = null;
  // While the scene holds, the letters come loose twice, timed with the two choices, and are back in place
  // before the scene changes: first each word fans its letters back into a stack, then a wave rolls through
  // them, dropping letters back behind their neighbours.
  const chor = { a: 0, b: 0, t: 0 };
  const win = (x, a, b) => ease(clamp01((x - a) / 0.8)) * (1 - ease(clamp01((x - (b - 0.9)) / 0.9)));
  function camHold(now) {
    ctx.camFx.pitch = PITCH;
    ctx.camFx.lift = Math.sin(now / 1000 * 0.2) * 0.04 * L.unit;
  }
  layout();
  st.base = 0; st.baseCount = 2; st.world = 0;

  const materials = [letterMat, haloMat, ...(leafMats.fir ? [leafMats.fir] : []), table.material, desk.material, face.material, tileMat, rainMat, snowMat, ...Object.values(leafMats), ...Object.values(barkMats), slabMat, ...buttons.map((b) => b.mat), ...lineMats];
  const api = {
    key: 'holo', name: 'Hologram', tone: 'light', bg: 7, root, items, materials, hold: 7600, twistWord: null, morph: 0.32,
    // The letters print up out of the cuts in a sweep from left to right while the workshop lights go down.
    delays(count) { return letters.map((l) => 0.16 + clamp01((l.pivot[0] + 5.5) / 11) * 0.18 + (2 - l.word) * 0.03); },
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); layout(); },
    setBackdrop(a) { world.visible = a > 0.01; },
    bgT(t, from) { return from === 'laser' ? clamp01((t - 0.12) / 0.3) : null; },
    reset() {
      items.forEach((it, i) => { LU.uPrint.value[i] = 1.2; LU.uFace.value[i] = 1; it.outline.visible = false; it.lm.opacity = 0; it.mesh.visible = true; });
      W.uWire.value = 0; W.uFade.value = 1; blueU.value = 0; LU.uWarm.value = 0; st.outGlitch = 0; groundU.uBlueLine.value = 0;
      worldObjs.forEach((w) => { w.hideAt = false; });
      holdStart = performance.now();
      // The scene holds on the world that built during the arrival, then makes two more choices.
      st.base = st.world; st.baseCount = st.count;
    },
    debug(k, u, wire = 0, ca = 0, cb = 0) { debug = { k, u, wire, ca, cb }; },
    scene(role, t, other) {
      sceneAt = performance.now();
      debug = null;
      if (role === 'in') {
        // The plywood tips back into the desk; the camera rises to look down on the table.
        // The camera rises to look down on the table once the board has dissolved.
        const u = ease(clamp01((t - 0.46) / 0.44));
        ctx.camFx.pitch = PITCH * u;
        LU.uWarm.value = other === 'laser' ? 1 - clamp01((t - 0.2) / 0.5) : 0;
        W.uWire.value = 0; W.uFade.value = 1; blueU.value = 0; st.outGlitch = 0; groundU.uBlueLine.value = 0;
        beamU.uAmt.value = clamp01((t - 0.18) / 0.3);
        worldObjs.forEach((w) => { w.hideAt = false; });
        st.world = 0; st.count = 1; st.press = 0; st.brk = 0;
        st.gaugeFrom = 0.3; st.radarFrom = [0.3, 0.3, 0.3, 0.3, 0.3];
        st.build = clamp01((t - 0.5) / 0.5);
      } else {
        // The dive: the world flickers out to its wireframe and the camera swoops down until it looks straight
        // onto the plinth's tile grid, zoomed so one tile is one square of the blueprint's grid; the grid
        // lines then simply become the blueprint's.
        const u = clamp01((t - 0.04) / 0.56);
        const e = ease(u);
        const top = L.ty + L.ph + L.pd * 0.035;
        ctx.camFx.pitch = lerp(PITCH, 1.55, e);
        ctx.camFx.dz = L.cz * e;
        ctx.camFx.lift = top * e;
        const halfTarget = (L.pw / COLS) * ctx.lineRes.x / (2 * 120);
        const halfNow = ctx.view.dist * ctx.view.tanV * ctx.view.aspect;
        ctx.camFx.zoom = (halfNow / halfTarget - 1) * e;
        st.outGlitch = t < 0.3 ? Math.sin(Math.PI * t / 0.3) * 0.9 : 0;
        W.uWire.value = t > 0.16 ? 1 : 0;
        worldObjs.forEach((w) => { w.hideAt = t > 0.16; });
        groundU.uBlueLine.value = clamp01((t - 0.45) / 0.3);
        W.uFade.value = 1 - clamp01((t - 0.62) / 0.3);
        blueU.value = clamp01((t - 0.3) / 0.3);
        beamU.uAmt.value = 1 - clamp01(t / 0.25);
      }
    },
    tick(time, now) {
      const inScene = now - sceneAt < 80;
      if (!inScene) {
        if (debug) {
          st.world = debug.k; st.build = debug.u; st.brk = 0; st.press = 0; W.uWire.value = debug.wire;
        } else stepHold((now - holdStart) / 1000);
        camHold(now);
      }
      const sec = (now - holdStart) / 1000;
      chor.a = inScene ? 0 : debug ? debug.ca : win(sec, 0.3, 3.1);
      chor.b = inScene ? 0 : debug ? debug.cb : win(sec, 3.8, 6.8);
      chor.t = time;
      if (!inScene) beamU.uAmt.value = 1;
      if (WORLDS[st.world].rain) {
        if (now > flash.next) { flash.v = 1; flash.next = now + 1400 + Math.random() * 2600; }
        flash.v *= 0.86;
      } else flash.v = 0;
      if (world.visible) applyWorld(time);
    },
    hover(it, near, dx, dy, mo) {
      it.glow += (Math.max(near, Math.max(0, mo.lift) * 0.25) - it.glow) * 0.2;
      LU.uGlow.value[it.letter.index] = it.glow;
      const i = it.letter.index, w = it.letter.word, rel = it.pivot[0] - wordCx[w];
      let x = 0, y = 0, z = 0, rx = 0, ry = 0;
      // The stack: letters slide in towards their word's centre and step back, the outer ones furthest.
      x -= rel * 0.22 * chor.a;
      z -= chor.a * ((w === 1 ? 0.5 : 1.5) + Math.abs(rel) * 0.4);
      ry += chor.a * rel * 0.07;
      // The wave: each letter drops back in turn, overlapping its neighbours, and rises again.
      const ph = Math.sin(chor.t * 1.6 - i * 0.45);
      z -= chor.b * (1.1 + 0.9 * ph);
      x += chor.b * ph * 0.22 * (w === 1 ? -1 : 1);
      y += chor.b * 0.12 * Math.cos(chor.t * 1.6 - i * 0.45);
      rx += chor.b * 0.22 * ph;
      it.holder.position.set(it.pivot[0] + x, it.pivot[1] + y, it.pivot[2] + z + near * 0.25 + mo.lift * 0.06);
      it.holder.rotation.set(-dy * near * 0.35 + mo.twist + rx, dx * near * 0.4 + ry, 0);
    },
    // Printed upward in light, slice by slice.
    morphIn(i, m) {
      const it = items[i];
      LU.uPrint.value[i] = m <= 0 ? -0.01 : 0.02 + ease(m) * 1.1;
      LU.uFace.value[i] = 1;
      it.mesh.visible = it.halo.visible = m > 0;
      it.outline.visible = false;
    },
    // A flicker, then the light drops out and leaves the outline, which hands over to the blueprint's pen.
    morphOut(i, m) {
      const it = items[i];
      const tt = performance.now() / 1000;
      const fl = m > 0.02 && m < 0.14 ? (Math.sin(tt * 47) > -0.3 ? 1 : 0.35) : 1;
      LU.uPrint.value[i] = 1.2;
      LU.uFace.value[i] = (1 - clamp01((m - 0.12) / 0.18)) * fl;
      it.mesh.visible = it.halo.visible = LU.uFace.value[i] > 0.01;
      it.outline.visible = m > 0.1 && m < 0.95;
      it.lm.opacity = clamp01((m - 0.1) / 0.1) * (1 - clamp01((m - 0.55) / 0.35));
    },
  };
  return api;
}
