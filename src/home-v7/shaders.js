// GLSL for the home hero: six art styles for the 3D headline and its background.
// Everything is procedural: no textures, so the whole look costs a few kilobytes.

export const COMMON = /* glsl */ `
uniform float uTime;
uniform float uIn;
uniform vec2 uRes;
uniform float uDpr;

const vec3 PAPER = vec3(0.953, 0.941, 0.914);
const vec3 INK = vec3(0.035, 0.082, 0.251);
const vec3 CORAL = vec3(0.937, 0.463, 0.478);
const vec3 BLUE = vec3(0.184, 0.592, 0.757);
const vec3 GREEN = vec3(0.145, 0.647, 0.514);
const vec3 SUN = vec3(0.965, 0.769, 0.333);
const vec3 PLUM = vec3(0.082, 0.024, 0.051);

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
  return s;
}
vec3 tint(float f) {
  int k = int(mod(f + 0.5, 4.0));
  return k == 0 ? CORAL : k == 1 ? BLUE : k == 2 ? GREEN : SUN;
}
// Grid lines in CSS pixels, centred on the screen. Returns 0..1 line coverage.
float gridLine(vec2 uv, float stepPx, float widthPx) {
  vec2 px = (uv - 0.5) * uRes / uDpr;
  vec2 g = abs(fract(px / stepPx + 0.5) - 0.5) * stepPx;
  float d = min(g.x, g.y);
  return 1.0 - smoothstep(widthPx * 0.5, widthPx * 0.5 + 1.0, d);
}

// Transition masks. Positive = the outgoing style, negative = the incoming one.
// 1 ink wipe, 2 dissolve, 3 iris, 4 soft sweep (background only).
float maskEdge(int mode, float t, vec2 uv, vec3 wp, bool letter) {
  float asp = uRes.x / uRes.y;
  if (mode == 1) {
    float n = fbm(vec3(uv * vec2(asp, 1.0) * 3.0, 1.7));
    float x = uv.x * 0.75 + (1.0 - uv.y) * 0.25 + (n - 0.5) * 0.4;
    return x - mix(-0.3, 1.3, t);
  }
  if (mode == 2) {
    float n = letter ? fbm(wp * 2.4 + 3.1) : fbm(vec3(uv * vec2(asp, 1.0) * 3.5, 4.2));
    return n - mix(0.08, 0.92, t);
  }
  if (mode == 4) {
    float x = uv.x * 0.7 + uv.y * 0.3;
    return x - mix(-0.35, 1.35, t);
  }
  vec2 c = (uv - 0.5) * vec2(asp, 1.0);
  float d = length(c) + (noise(vec3(atan(c.y, c.x) * 2.5, t * 3.0, 0.0)) - 0.5) * 0.06;
  return d - mix(-0.08, 0.5 * length(vec2(asp, 1.0)) + 0.12, t);
}
`;

const BG_FUNCS = [
  /* glsl */ `
vec3 bgGlass(vec2 uv) {
  // The Craig-Martin room's wall: flat blush pink, a whisper lighter towards the top. The floor and window are real geometry.
  return mix(vec3(0.95, 0.85, 0.83), vec3(0.97, 0.89, 0.87), uv.y);
}
`,
  /* glsl */ `
vec3 bgClay(vec2 uv) {
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  vec3 c = mix(vec3(0.965, 0.925, 0.875), vec3(0.985, 0.835, 0.765), smoothstep(0.0, 1.0, uv.y));
  c = mix(c, vec3(0.80, 0.90, 0.94), 0.45 * smoothstep(0.75, 0.0, length(p - vec2(0.55 * asp, -0.35))));
  c = mix(c, vec3(0.99, 0.80, 0.70), 0.5 * smoothstep(0.6, 0.0, length(p - vec2(-0.5 * asp, 0.4))));
  float sh = exp(-pow(p.x / (0.42 * max(asp, 0.8)), 2.0) - pow((p.y + 0.17) / 0.06, 2.0));
  c *= 1.0 - 0.14 * sh;
  return c;
}
`,
  /* glsl */ `
vec3 bgInk(vec2 uv) {
  vec2 px = uv * uRes / uDpr;
  float d = abs(fract(px.y / 4.0) - 0.5) * 4.0;
  vec3 c = mix(CORAL, vec3(0.84, 0.34, 0.37), 0.4 * (1.0 - smoothstep(0.4, 1.2, d)));
  float v = length((uv - 0.5) * vec2(1.0, 0.8));
  return c * (1.0 - 0.2 * smoothstep(0.3, 0.85, v));
}
`,
  /* glsl */ `
uniform float uFlash;
uniform vec3 uFlashColor;
vec3 bgChrome(vec2 uv) {
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  float n = fbm(vec3(p * 1.4 + vec2(uTime * 0.03, 0.0), uTime * 0.05));
  float n2 = fbm(vec3(p * 3.0 - vec2(0.0, uTime * 0.04), 7.0 + uTime * 0.08));
  vec3 c = mix(vec3(0.025, 0.03, 0.09), vec3(0.10, 0.08, 0.25), smoothstep(0.3, 0.8, n));
  c += vec3(0.25, 0.45, 1.0) * 0.2 * smoothstep(0.55, 0.85, n2) * smoothstep(0.0, 0.8, uv.y);
  c += vec3(0.55, 0.25, 0.8) * 0.14 * exp(-length(p - vec2(0.0, -0.6)) * 1.8);
  c += uFlashColor * uFlash * (0.2 + 0.6 * smoothstep(0.4, 0.9, n));
  // Falling rain, in two depths, slanting slightly.
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 r = vec2((uv.x * uRes.x / uDpr) / (5.0 + fk * 4.0) + uv.y * (3.0 + fk * 2.0), uv.y * uRes.y / uDpr / (90.0 + fk * 60.0) + uTime * (2.6 - fk * 0.9));
    float col = floor(r.x);
    float hh = hash(vec3(col, fk, 2.0));
    float yy = fract(r.y + hh * 13.0);
    float w = abs(fract(r.x) - 0.5);
    float streak = smoothstep(0.1, 0.0, w) * smoothstep(0.0, 0.2, yy) * smoothstep(0.6, 0.2, yy) * step(0.5, hh);
    c += vec3(0.6, 0.72, 1.0) * streak * (0.14 - fk * 0.05);
  }
  return c * (1.0 - 0.35 * smoothstep(0.5, 1.2, length(p)));
}
`,
  /* glsl */ `
vec3 paperLayer(vec3 c, vec2 uv, float x, float h, float ph, vec3 col) {
  float edge = h + 0.035 * sin(x * 3.1 + ph + uTime * 0.3) + 0.018 * sin(x * 7.3 - ph * 1.7 - uTime * 0.2);
  float d = uv.y - edge;
  c *= 1.0 - 0.25 * exp(-max(d, 0.0) * 70.0) * step(0.0, d);
  return mix(col * (0.96 + 0.04 * smoothstep(-0.2, 0.0, d)), c, smoothstep(-0.0015, 0.0015, d));
}
float tapeMask(vec2 p, vec2 c, vec2 h, float ang) {
  vec2 q = p - c;
  float cs = cos(ang), sn = sin(ang);
  q = vec2(cs * q.x + sn * q.y, -sn * q.x + cs * q.y);
  float torn = (noise(vec3(q.y * 60.0, ang * 10.0, 1.0)) - 0.5) * 0.012;
  vec2 d = abs(q) - h - vec2(torn, 0.0);
  return 1.0 - smoothstep(0.0, 0.002, max(d.x, d.y));
}
vec3 bgPaper(vec2 uv) {
  // Soft, pale handmade paper: warm, fibrous, lit from the top left, with one faint old fold.
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  vec2 px = uv * uRes / uDpr;
  vec3 c = mix(vec3(0.93, 0.89, 0.84), vec3(0.97, 0.95, 0.91), smoothstep(-0.7, 0.6, p.y - p.x * 0.3));
  c *= 0.965 + 0.05 * fbm(vec3(px * 0.03, 2.0)) + 0.02 * noise(vec3(px * 0.6, 5.0));
  float fold = p.x * 0.55 + p.y * 0.2 - 0.12;
  c *= 1.0 - 0.025 * smoothstep(0.0, 0.25, fold) + 0.02 * exp(-abs(fold) * 180.0);
  c += vec3(0.04, 0.03, 0.01) * exp(-length(p - vec2(-0.35, 0.45)) * 1.5);
  return c * (1.0 - 0.14 * smoothstep(0.45, 1.2, length(p)));
}
`,
  /* glsl */ `
uniform sampler2D uDecor;
vec3 bgPrint(vec2 uv) {
  vec3 c = vec3(0.043, 0.20, 0.36);
  vec2 cell = floor((uv - 0.5) * uRes / uDpr / 120.0);
  float rv = clamp(uIn * 1.8 - (uv.x * 0.55 + (1.0 - uv.y) * 0.45) - hash(vec3(cell, 3.0)) * 0.25, 0.0, 1.0);
  c = mix(c, vec3(0.55, 0.80, 0.95), 0.11 * gridLine(uv, 24.0, 1.0) * rv);
  c = mix(c, vec3(0.70, 0.88, 1.0), 0.24 * gridLine(uv, 120.0, 1.0) * rv);
  vec2 duv = uv + vec2(sin(uTime * 0.05), cos(uTime * 0.04)) * 0.003;
  float sk = texture2D(uDecor, duv).r;
  c = mix(c, vec3(0.80, 0.93, 1.0), sk * 0.42 * rv);
  c *= 1.0 - 0.3 * smoothstep(0.35, 0.95, length(uv - 0.5));
  float s = fract(uTime * 0.11);
  return c + vec3(0.3, 0.6, 0.8) * 0.06 * exp(-abs(uv.y - (1.15 - s * 1.3)) * 50.0);
}
`
];
BG_FUNCS.push(/* glsl */ `
vec2 hexCell(vec2 p) {
  const vec2 sz = vec2(1.0, 1.7320508);
  vec2 a = mod(p, sz) - sz * 0.5;
  vec2 b = mod(p - sz * 0.5, sz) - sz * 0.5;
  return dot(a, a) < dot(b, b) ? a : b;
}
vec3 bgPlate(vec2 uv) {
  // A laser cutter's bed: smoked acrylic over a honeycomb grid lit from below, smoke rising,
  // and the gantry rail sliding up and down with its red pilot dot.
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  vec2 px = (uv - 0.5) * uRes / uDpr;
  vec3 c = mix(vec3(0.045, 0.032, 0.045), vec3(0.09, 0.055, 0.075), smoothstep(-0.7, 0.7, p.y - p.x * 0.2));
  vec2 g = abs(hexCell(px / 20.0));
  float hexd = max(dot(g, normalize(vec2(1.0, 1.7320508))), g.x);
  float edge = smoothstep(0.43, 0.5, hexd);
  vec2 l1 = p - vec2(-0.55 + 0.12 * sin(uTime * 0.13), -0.35), l2 = p - vec2(0.62, 0.3 + 0.1 * sin(uTime * 0.17));
  float glow = exp(-dot(l1, l1) * 4.0) + 0.8 * exp(-dot(l2, l2) * 5.0);
  c += vec3(0.95, 0.42, 0.3) * glow * 0.14;
  c += vec3(0.32, 0.2, 0.22) * edge * (0.25 + 0.75 * glow);
  float sm = fbm(vec3(p * 2.2 + vec2(0.0, -uTime * 0.09), uTime * 0.05));
  c += vec3(0.4, 0.27, 0.28) * smoothstep(0.55, 0.85, sm) * 0.2;
  float sheen = exp(-pow((p.x * 0.6 + p.y - 0.2 + sin(uTime * 0.2) * 0.25) * 2.2, 2.0));
  c += vec3(0.22, 0.14, 0.16) * sheen * 0.3;
  float gy = sin(uTime * 0.21) * 0.4;
  float px1 = uDpr / uRes.y;
  c += vec3(0.55, 0.45, 0.48) * 0.35 * (1.0 - smoothstep(px1, px1 * 3.0, abs(p.y - gy)));
  c += vec3(0.3, 0.22, 0.25) * 0.12 * exp(-abs(p.y - gy) * 40.0);
  vec2 hd = p - vec2(sin(uTime * 0.53) * 0.46 * asp, gy);
  c += vec3(1.0, 0.25, 0.2) * (exp(-length(hd) * 140.0) * 1.2 + exp(-length(hd) * 18.0) * 0.18);
  return c * (1.0 - 0.3 * smoothstep(0.5, 1.2, length(p)));
}
`);
BG_FUNCS.push(/* glsl */ `
vec3 bgHolo(vec2 uv) {
  // A dark studio around the hologram table: near-black, a cool haze above the table, and a few out-of-focus
  // lights far behind.
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  // A deep blue-grey room rather than black, so arriving from the warm workshop is not a blackout.
  vec3 c = mix(vec3(0.03, 0.04, 0.055), vec3(0.075, 0.1, 0.13), smoothstep(-0.6, 0.3, p.y) * smoothstep(0.7, 0.1, p.y));
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    vec2 o = vec2(sin(fk * 2.4 + 0.7) * 0.8 * asp, 0.28 + 0.16 * sin(fk * 1.7));
    float r = 0.035 + 0.025 * fract(fk * 0.37);
    float d = length(p - o);
    float disc = smoothstep(r, r * 0.8, d) * (0.6 + 0.4 * smoothstep(r * 0.5, r, d));
    vec3 col = mod(fk, 3.0) < 1.0 ? vec3(1.0, 0.7, 0.42) : vec3(0.45, 0.7, 1.0);
    c += col * disc * (0.05 + 0.02 * sin(uTime * 0.4 + fk));
  }
  return c * (1.0 - 0.35 * smoothstep(0.4, 1.1, length(p)));
}
`);
const BG_NAMES = ['bgGlass', 'bgClay', 'bgInk', 'bgChrome', 'bgPaper', 'bgPrint', 'bgPlate', 'bgHolo'];

export const BG_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Background, one small program per style. Slot 0 fills the screen; slot 1 lays the incoming style over it through the mask.
export const bgFrag = (style) => COMMON + BG_FUNCS[style] + /* glsl */ `
uniform int uSlot;
uniform int uBgMode;
uniform float uBgT;
uniform vec3 uBgEdge;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = ${BG_NAMES[style]}(uv);
  if (uSlot == 0) { gl_FragColor = vec4(c, 1.0); return; }
  float e = maskEdge(uBgMode, uBgT, uv, vec3(0.0), false);
  if (uBgMode == 4) { gl_FragColor = vec4(c, 1.0 - smoothstep(-0.18, 0.18, e)); return; }
  if (uBgMode == 5) { gl_FragColor = vec4(c, smoothstep(0.0, 1.0, uBgT)); return; }
  if (e >= 0.0) discard;
  c = mix(c, uBgEdge, (1.0 - smoothstep(0.0, 0.03, abs(e))) * 0.85);
  gl_FragColor = vec4(c, 1.0);
}
`;

export const LETTER_VERT = /* glsl */ `
attribute float aLetter;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
varying vec3 vO;
varying float vL;
void main() {
  vO = position;
  vL = aLetter;
  vec4 lp = vec4(position, 1.0);
  vec3 ln = normal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp;
  ln = mat3(instanceMatrix) * ln;
#endif
  vec4 w = modelMatrix * lp;
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vV = mv.xyz;
  vN = normalize(normalMatrix * ln);
  gl_Position = projectionMatrix * mv;
}
`;

const SHADE = /* glsl */ `
vec3 shade(vec3 N, vec3 V, vec3 L) {
  float ndv = max(dot(N, V), 0.0);
#if STYLE == 0
  // Glass: refracts the live background with dispersion; a puffed normal makes faces read as thick and curved.
  vec2 suv = gl_FragCoord.xy / uRes;
  vec3 P = normalize(N + vec3(vO.xy * 0.9, 0.0));
  float th = 1.0 - ndv;
  float pth = 1.0 - max(dot(P, V), 0.0);
  vec2 off = P.xy * (0.06 + 0.12 * th);
  vec3 c;
  c.r = bgGlass(suv - off * 0.8).r;
  c.g = bgGlass(suv - off).g;
  c.b = bgGlass(suv - off * 1.25).b;
  c = mix(c, vec3(0.97, 0.99, 1.0), 0.04);
  c = mix(c, c * vec3(0.38, 0.5, 0.72), smoothstep(0.25, 0.85, th) * 0.85);
  vec3 R = reflect(-V, P);
  float box = smoothstep(0.32, 0.4, R.y) * (1.0 - smoothstep(0.6, 0.68, R.y)) * smoothstep(-0.75, -0.45, R.x) * (1.0 - smoothstep(0.1, 0.35, R.x));
  float side = smoothstep(0.55, 0.65, R.x) * (1.0 - smoothstep(0.8, 0.9, R.x));
  c += box * 0.75 + side * vec3(1.0, 0.95, 0.92) * 0.35;
  c = mix(c, vec3(1.0), pow(pth, 2.6) * 0.35);
  c += pow(max(dot(reflect(-L, N), V), 0.0), 70.0) * 1.4;
  c *= 1.0 - 0.6 * smoothstep(0.75, 1.0, th);
  return c;
#elif STYLE == 1
  // Clay: soft wrap light, warm rim, matte grain.
  vec3 base = tint(vL);
  float wrap = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
  vec3 c = base * (0.42 + 0.68 * wrap);
  c += pow(1.0 - ndv, 2.4) * 0.2 * vec3(1.0, 0.9, 0.85);
  c += pow(max(dot(reflect(-L, N), V), 0.0), 16.0) * 0.22;
  c *= 0.84 + 0.16 * smoothstep(-0.12, 0.12, vO.z);
  return c + (hash(vec3(floor(gl_FragCoord.xy), 3.0)) - 0.5) * 0.035;
#elif STYLE == 2
  // Engraving: screen-space hatching, line width follows the light, ink outline.
  float l = clamp(dot(N, L) * 0.55 + 0.5, 0.0, 1.0);
  vec2 p = gl_FragCoord.xy / uDpr;
  float d1 = abs(fract((p.x + p.y) / 5.0) - 0.5) * 5.0;
  float w1 = (1.0 - l) * 2.6;
  float a1 = (1.0 - smoothstep(w1 - 0.5, w1 + 0.5, d1)) * step(0.15, w1);
  float d2 = abs(fract((p.x - p.y) / 5.0) - 0.5) * 5.0;
  float w2 = max(0.0, 0.62 - l) * 4.0;
  float a2 = (1.0 - smoothstep(w2 - 0.5, w2 + 0.5, d2)) * step(0.15, w2);
  float ink = max(max(a1, a2), 1.0 - smoothstep(0.22, 0.38, ndv));
  return mix(vec3(0.985, 0.965, 0.925), INK, ink);
#elif STYLE == 3
  // Liquid chrome: puffed, rippling normals reflecting a bright plum and coral studio.
  vec3 n = N + vec3(vO.xy * 1.1, 0.0);
  n.xy += 0.06 * vec2(sin(vW.y * 9.0 + uTime * 2.2), cos(vW.x * 7.0 - uTime * 1.7));
  n = normalize(n);
  vec3 R = reflect(-V, n);
  float y = R.y;
  vec3 sky = mix(vec3(0.62, 0.22, 0.38), vec3(1.0, 0.82, 0.78), smoothstep(0.05, 0.8, y));
  vec3 ground = mix(vec3(0.02, 0.005, 0.01), vec3(0.28, 0.1, 0.18), smoothstep(-0.9, 0.0, y));
  vec3 env = mix(ground, sky, smoothstep(-0.02, 0.02, y));
  env += exp(-abs(y - 0.02) * 30.0) * 1.1;
  env += smoothstep(0.62, 0.7, R.x) * (1.0 - smoothstep(0.86, 0.94, R.x)) * 0.9;
  env += vec3(0.65, 0.82, 1.0) * smoothstep(0.6, 0.7, -R.x) * 0.55;
  return env + pow(1.0 - max(dot(n, V), 0.0), 4.0) * 0.3;
#elif STYLE == 4
  // Paper cut-out: flat coloured faces, darker sides, fibre grain, crisp fold line.
  vec3 face = (vL > 10.5 && vL < 21.5) ? CORAL : vec3(0.98, 0.97, 0.94);
  float front = smoothstep(0.82, 0.92, ndv);
  vec3 c = mix(face * (0.58 + 0.12 * N.y), face, front);
  c *= 0.93 + 0.1 * fbm(vec3(gl_FragCoord.xy / uDpr * 0.12, 7.0));
  return mix(c, vec3(1.0), (1.0 - smoothstep(0.0, 0.05, abs(ndv - 0.87))) * 0.4);
#else
  // Blueprint: surface grid, glowing creases and silhouette, a scan line passing.
  vec2 q = vO.xy * 16.0;
  vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
  float grid = 1.0 - clamp(min(g.x, g.y), 0.0, 1.0);
  float crease = clamp(length(fwidth(N)) * 5.0, 0.0, 1.0);
  float rim = smoothstep(0.5, 0.05, ndv);
  float scan = exp(-abs(vW.y - (3.0 - fract(uTime * 0.11) * 7.0)) * 5.0);
  vec3 cy = vec3(0.78, 0.94, 1.0);
  return vec3(0.06, 0.27, 0.46) + cy * (grid * 0.22 + crease * 0.9 + rim * 0.75 + scan * 0.3);
#endif
}
`;

export const letterFrag = (style) => COMMON + (style === 0 ? BG_FUNCS[0] : '') + `#define STYLE ${style}\n` + /* glsl */ `
uniform int uMaskMode;
uniform float uMaskT;
uniform int uSlot;
uniform vec3 uEdge;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
varying vec3 vO;
varying float vL;
` + SHADE + /* glsl */ `
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vV);
  vec3 L = normalize(vec3(-0.45, 0.65, 0.62));
  float e = 1.0;
  if (uMaskMode > 0) {
    e = maskEdge(uMaskMode, uMaskT, gl_FragCoord.xy / uRes, vW, true);
    if (uSlot == 0 && e < 0.0) discard;
    if (uSlot == 1 && e >= 0.0) discard;
  }
  vec3 col = shade(N, V, L);
  if (uMaskMode > 0) col = mix(col, uEdge, 1.0 - smoothstep(0.0, 0.035, abs(e)));
  gl_FragColor = vec4(col, 1.0);
}
`;

// Water on the lens for the chrome scene. Our own model: beaded droplets that appear and evaporate,
// and larger drops that slide down in stick-slip steps, leaving a trail of small beads and wiping a clear path.
// Each drop refracts the finished frame behind it and catches a highlight.
export const RAIN_FRAG = /* glsl */ `
uniform sampler2D uScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uRain;
uniform float uDpr;
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// A drop as a lens: returns (height, offset to the drop's centre in its own radius units).
vec3 lens(vec2 d, float r) {
  if (r <= 0.0) return vec3(0.0);
  vec2 u = d / r;
  float r2 = dot(u, u);
  return r2 < 1.0 ? vec3(sqrt(1.0 - r2), u) : vec3(0.0);
}
vec4 pick(vec4 a, vec4 b) { return b.x > a.x ? b : a; }
// Beads that form and evaporate. (height, u.x, u.y, radius)
vec4 beads(vec2 q, float scale, float density, float t, float seed) {
  vec2 g = q * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float a = h2(id + seed), b = h2(id + seed + 7.3), c = h2(id + seed + 19.1);
  if (a > density) return vec4(0.0);
  vec2 ctr = (vec2(b, c) - 0.5) * 0.5;
  float life = fract(t * (0.02 + 0.04 * b) + c);
  float r = (0.16 + 0.26 * a / density) * smoothstep(0.0, 0.1, life) * smoothstep(1.0, 0.8, life);
  vec3 l = lens(f - ctr, r);
  return vec4(l, r / scale);
}
// Running drops: one per column, stepping down; a trail of small beads above; a clear path wiped behind.
vec4 runners(vec2 q, float t, out float wipe) {
  wipe = 0.0;
  float cols = 5.0;
  float ci = floor(q.x * cols);
  float h = h1(ci + 3.0), hb = h1(ci + 11.0), hc = h1(ci + 23.0);
  if (h < 0.3) return vec4(0.0);
  float phase = t * (0.045 + 0.06 * hb) + hc * 9.0;
  float cyc = fract(phase);
  float steps = 6.0;
  float fall = (floor(cyc * steps) + smoothstep(0.0, 1.0, pow(fract(cyc * steps), 0.5))) / steps;
  float y = 1.25 - 1.5 * fall;
  float colW = 1.0 / cols;
  float x = (ci + 0.5 + (hb - 0.5) * 0.6) * colW + 0.008 * sin(q.y * 24.0 + h * 6.0);
  float r = colW * (0.1 + 0.07 * h);
  vec2 d = (q - vec2(x, y)) * vec2(1.0, 0.85);
  vec4 best = vec4(lens(d, r), r);
  float above = q.y - y;
  float L = 0.22 + 0.35 * hc;
  if (above > 0.0 && above < L) {
    float k = above / (r * 1.5);
    float kf = floor(k);
    vec2 dt = vec2(q.x - x - (h1(kf + ci * 7.0) - 0.5) * r * 0.5, (fract(k) - 0.5) * r * 1.5);
    float rt = r * 0.4 * (1.0 - above / L) * step(0.3, h1(kf * 3.1 + ci));
    best = pick(best, vec4(lens(dt, rt), rt));
    wipe = smoothstep(r * 1.3, r * 0.7, abs(q.x - x)) * (1.0 - above / L);
  }
  return best;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 q = vec2(uv.x * asp, uv.y);
  float t = uTime;
  float wipe;
  vec4 run = runners(q, t, wipe);
  vec4 st = pick(beads(q, 22.0, 0.5, t, 1.0), beads(q, 9.0, 0.22, t, 5.0));
  st.x *= 1.0 - wipe;
  vec4 dr = pick(st, run);
  float H = dr.x * step(0.001, uRain);
  vec3 col;
  if (H > 0.0) {
    // Through a drop the world is flipped and pulled in, like a tiny lens; the rim darkens; a highlight sits top-left.
    vec2 u = dr.yz;
    vec2 off = -u * dr.w * 2.6 * vec2(1.0 / asp, 1.0) * uRain;
    col = texture2D(uScene, clamp(uv + off, 0.001, 0.999)).rgb;
    col *= 1.0 + 0.1 * H;
    float rim = smoothstep(0.55, 1.0, length(u));
    col *= 1.0 - 0.45 * rim * rim;
    vec2 hl = u - vec2(-0.35, 0.38);
    col += vec3(1.0) * smoothstep(0.22, 0.0, length(hl)) * 0.85;
    col += vec3(0.75, 0.85, 1.0) * smoothstep(0.25, 0.0, length(u - vec2(0.3, -0.45))) * 0.15;
    col = mix(texture2D(uScene, uv).rgb, col, smoothstep(0.0, 0.12, H) * uRain);
  } else {
    col = texture2D(uScene, uv).rgb;
  }
  col = mix(col, col * vec3(0.94, 0.96, 1.03), uRain * 0.35);
  gl_FragColor = vec4(col, 1.0);
}
`;
