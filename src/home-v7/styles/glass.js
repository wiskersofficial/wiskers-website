// Glass: clear refracting letters. Leaves by cracking where the cursor clicks, then smashing.
// Arrives by filling up from the blueprint outlines, like glass poured into a mould.
import { Mesh, Object3D, ShaderMaterial, Float32BufferAttribute, DoubleSide, Vector3 } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON } from '../shaders.js';
import { loadFont, placeLetters, extrudeLetter, rng, MAX_LETTERS } from '../text.js';

const VERT = /* glsl */ `
attribute float aLetter;
attribute float aWord;
attribute vec3 aShard;
attribute vec3 aRand;
attribute float aEdge;
attribute float aY;
uniform float uSmash[${MAX_LETTERS}];
uniform float uCrack[${MAX_LETTERS}];
uniform float uFill[${MAX_LETTERS}];
uniform vec3 uImpact[3];
uniform float uForce[3];
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vCrack;
varying float vY;
varying float vFill;
varying float vAlpha;
vec3 rotAxis(vec3 v, vec3 a, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}
void main() {
  int li = int(aLetter + 0.5);
  int wi = int(aWord + 0.5);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 wn = normalize(mat3(modelMatrix) * normal);
  vec3 c = (modelMatrix * vec4(aShard, 1.0)).xyz;
  vec3 imp = uImpact[wi];
  float d = length(c.xy - imp.xy);
  float ck = uCrack[li];
  float reach = smoothstep(d - 0.35, d, ck * 4.5);
  vCrack = aEdge * reach;
  wp.xyz += (aRand - 0.5) * 0.06 * reach * ck;
  float sm = uSmash[li];
  vAlpha = 1.0;
  if (sm > 0.0) {
    float delay = clamp(d * 0.09, 0.0, 0.45);
    float s = clamp((sm - delay) / (1.0 - delay), 0.0, 1.0);
    vec3 axis = normalize(aRand - 0.5 + vec3(0.001));
    float ang = s * (2.5 + aRand.x * 7.0);
    vec3 rel = rotAxis(wp.xyz - c, axis, ang) * (1.0 - 0.55 * s * s);
    wn = rotAxis(wn, axis, ang);
    float f = uForce[wi];
    vec3 dir = normalize(vec3((c.xy - imp.xy) * (0.6 + f), 0.6 + aRand.z * 1.5 * f) + (aRand - 0.5) * 0.8);
    wp.xyz = c + rel + dir * s * (0.6 + aRand.y * 2.2) * (0.4 + f) + vec3(0.0, -5.5 * s * s, 0.0);
    vAlpha = 1.0 - smoothstep(0.65, 1.0, s);
  }
  vO = position;
  vY = aY;
  vFill = uFill[li];
  vec4 mv = viewMatrix * wp;
  vV = mv.xyz;
  vN = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = COMMON + /* glsl */ `
uniform sampler2D uBgTex;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vCrack;
varying float vY;
varying float vFill;
varying float vAlpha;
vec3 bgAt(vec2 uv) { return texture2D(uBgTex, clamp(uv, 0.001, 0.999)).rgb; }
void main() {
  float wave = 0.025 * sin(vO.x * 14.0 + uTime * 5.0);
  if (vY > vFill + wave) discard;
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
  float crack = smoothstep(0.55, 0.9, vCrack);
  c = mix(c, vec3(1.0), crack);
  c = mix(c, c * 0.7, smoothstep(0.3, 0.55, vCrack) * (1.0 - crack));
  float men = (1.0 - smoothstep(0.0, 0.035, abs(vY - vFill - wave))) * step(vFill, 0.995);
  c += men * vec3(0.9, 0.97, 1.0);
  gl_FragColor = vec4(c, vAlpha);
}
`;

export async function createGlass(ctx) {
  const [sans, serif] = await Promise.all([loadFont('sans'), loadFont('serif')]);
  const { letters } = placeLetters([sans, serif, sans], [1, 1.2, 1]);
  const uniforms = {
    ...ctx.shared,
    uBgTex: ctx.bgTexture,
    uSmash: { value: new Array(MAX_LETTERS).fill(0) },
    uCrack: { value: new Array(MAX_LETTERS).fill(0) },
    uFill: { value: new Array(MAX_LETTERS).fill(1.2) },
    uImpact: { value: [new Vector3(-4, 1, 0), new Vector3(0, 0, 0), new Vector3(4, -1, 0)] },
    uForce: { value: [0.25, 1.0, 0.25] },
  };
  const material = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: DoubleSide, transparent: true });
  const tess = new TessellateModifier(ctx.coarse ? 0.13 : 0.1, 6);
  const root = new Object3D();
  const items = [];
  for (const l of letters) {
    // Build a few letters at a time, yielding in between, so the page stays responsive.
    if (l.index % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    const ex = extrudeLetter(l, (size) => ({
      depth: 0.26 * size, curveSegments: ctx.coarse ? 5 : 7, bevelEnabled: true,
      bevelThickness: 0.05 * size, bevelSize: 0.03 * size, bevelSegments: ctx.coarse ? 2 : 3,
    }));
    let geo = toCreasedNormals(ex.geo, 0.55);
    geo = tess.modify(geo);
    addShards(geo, l, ex, rng(l.index * 977 + 13));
    const mesh = new Mesh(geo, material);
    const holder = new Object3D();
    holder.position.set(...ex.pivot);
    holder.add(mesh);
    root.add(holder);
    items.push({ holder, mesh, letter: l, half: ex.half, pivot: ex.pivot });
  }

  const words = [0, 1, 2].map((w) => items.filter((it) => it.letter.word === w));
  // The cursor clicks the middle of "experiences"; the other words crack from their outer ends.
  const impactLetter = words[1][Math.floor(words[1].length / 2) - 1];
  uniforms.uImpact.value[0].set(words[0][0].pivot[0] - 0.4, words[0][0].pivot[1] + 0.3, 0);
  uniforms.uImpact.value[1].set(impactLetter.pivot[0], impactLetter.pivot[1] + impactLetter.half * 0.2, 0.3);
  const lastAt = words[2][words[2].length - 1];
  uniforms.uImpact.value[2].set(lastAt.pivot[0] + 0.4, lastAt.pivot[1] - 0.3, 0);

  const set = (arr, it, v) => { arr[it.letter.index] = v; };
  return {
    key: 'glass', name: 'Glass', tone: 'dark', bg: 0, bgMode: 5, root, items, materials: [material],
    impactPoint: () => uniforms.uImpact.value[1],
    reset() { items.forEach((it) => { set(uniforms.uSmash.value, it, 0); set(uniforms.uCrack.value, it, 0); set(uniforms.uFill.value, it, 1.2); }); },
    // Arrive: fill each letter from the bottom up; "experiences" fills letter by letter.
    enter(w, u) {
      const list = words[w];
      list.forEach((it, i) => {
        const span = w === 1 ? 0.45 : 0.7;
        const start = (i / Math.max(1, list.length - 1)) * (1 - span);
        const k = Math.min(1, Math.max(0, (u - start) / span));
        set(uniforms.uFill.value, it, k >= 1 ? 1.2 : -0.05 + k * 1.1);
        set(uniforms.uSmash.value, it, 0);
        set(uniforms.uCrack.value, it, 0);
      });
    },
    // Leave: crack spreads from the impact, then the word smashes.
    exit(w, u) {
      const crackEnd = w === 1 ? 0.3 : 0.4;
      words[w].forEach((it) => {
        set(uniforms.uCrack.value, it, Math.min(1, u / crackEnd));
        set(uniforms.uSmash.value, it, Math.max(0, (u - crackEnd) / (1 - crackEnd)));
      });
    },
  };
}

// Split a tessellated letter into shards: each triangle joins the nearest of a few random seeds.
// Each vertex learns its shard's centre, a random vector, whether it sits on a crack, and its height in the letter.
function addShards(geo, l, ex, rand) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const seedCount = 7 + Math.round(ex.halfW * ex.half * 18);
  const seeds = [];
  for (let i = 0; i < seedCount; i++) seeds.push([(rand() * 2 - 1) * ex.halfW, (rand() * 2 - 1) * ex.half]);
  const triShard = new Int32Array(n / 3);
  for (let t = 0; t < n / 3; t++) {
    const cx = (pos.getX(t * 3) + pos.getX(t * 3 + 1) + pos.getX(t * 3 + 2)) / 3;
    const cy = (pos.getY(t * 3) + pos.getY(t * 3 + 1) + pos.getY(t * 3 + 2)) / 3;
    let best = 0, bd = Infinity;
    seeds.forEach((s, i) => { const d = (s[0] - cx) ** 2 + (s[1] - cy) ** 2; if (d < bd) { bd = d; best = i; } });
    triShard[t] = best;
  }
  const centres = seeds.map(() => [0, 0, 0, 0]);
  for (let v = 0; v < n; v++) { const c = centres[triShard[(v / 3) | 0]]; c[0] += pos.getX(v); c[1] += pos.getY(v); c[2] += pos.getZ(v); c[3]++; }
  const rands = seeds.map(() => [rand(), rand(), rand()]);
  const aShard = new Float32Array(n * 3), aRand = new Float32Array(n * 3), aEdge = new Float32Array(n), aY = new Float32Array(n);
  const aLetter = new Float32Array(n).fill(l.index), aWord = new Float32Array(n).fill(l.word);
  const crackW = 0.035;
  for (let v = 0; v < n; v++) {
    const s = triShard[(v / 3) | 0];
    const c = centres[s];
    aShard[v * 3] = c[0] / c[3]; aShard[v * 3 + 1] = c[1] / c[3]; aShard[v * 3 + 2] = c[2] / c[3];
    aRand[v * 3] = rands[s][0]; aRand[v * 3 + 1] = rands[s][1]; aRand[v * 3 + 2] = rands[s][2];
    // Crack strength: closeness to the true boundary between the two nearest seeds.
    const x = pos.getX(v), y = pos.getY(v);
    let d1 = Infinity, d2 = Infinity, i1 = 0, i2 = 0;
    for (let k = 0; k < seeds.length; k++) {
      const d = (seeds[k][0] - x) ** 2 + (seeds[k][1] - y) ** 2;
      if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = k; } else if (d < d2) { d2 = d; i2 = k; }
    }
    const sep = Math.hypot(seeds[i1][0] - seeds[i2][0], seeds[i1][1] - seeds[i2][1]) || 1;
    const edgeDist = (d2 - d1) / (2 * sep);
    aEdge[v] = Math.max(0, 1 - edgeDist / crackW);
    aY[v] = (y + ex.half) / (2 * ex.half);
  }
  geo.setAttribute('aShard', new Float32BufferAttribute(aShard, 3));
  geo.setAttribute('aRand', new Float32BufferAttribute(aRand, 3));
  geo.setAttribute('aEdge', new Float32BufferAttribute(aEdge, 1));
  geo.setAttribute('aY', new Float32BufferAttribute(aY, 1));
  geo.setAttribute('aLetter', new Float32BufferAttribute(aLetter, 1));
  geo.setAttribute('aWord', new Float32BufferAttribute(aWord, 1));
}
