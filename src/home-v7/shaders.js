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
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  float t = uTime * 0.16;
  vec2 o1 = vec2(sin(t * 1.3) * 0.5, cos(t) * 0.22 + 0.08);
  vec2 o2 = vec2(cos(t * 0.9 + 2.0) * 0.55, sin(t * 1.1 + 1.0) * 0.26);
  vec2 o3 = vec2(sin(t * 0.7 + 4.0) * 0.4, cos(t * 1.4 + 3.0) * 0.2 - 0.12);
  vec3 c = PAPER;
  c = mix(c, CORAL, 0.75 * exp(-dot(p - o1, p - o1) * 6.0));
  c = mix(c, BLUE, 0.65 * exp(-dot(p - o2, p - o2) * 5.5));
  c = mix(c, GREEN, 0.5 * exp(-dot(p - o3, p - o3) * 8.0));
  vec2 o4 = vec2(cos(t * 0.6 + 5.0) * 0.3, sin(t * 0.8 + 2.0) * 0.18 + 0.05);
  c = mix(c, INK, 0.55 * exp(-dot(p - o4, p - o4) * 7.0));
  c = mix(c, INK, 0.14 * gridLine(uv, 44.0, 1.0));
  return c;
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
vec3 bgChrome(vec2 uv) {
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  float n = fbm(vec3(p * 1.5 + vec2(0.0, uTime * 0.05), uTime * 0.06));
  vec3 c = mix(PLUM, vec3(0.36, 0.09, 0.2), smoothstep(0.3, 0.75, n));
  c = mix(c, CORAL * 0.8, 0.4 * smoothstep(0.62, 0.9, n));
  float r = length(p - vec2(0.0, -0.04));
  c += vec3(0.65, 0.28, 0.38) * 0.07 * sin(r * 38.0 - uTime * 1.4) * exp(-r * 2.2);
  return c * (1.0 - 0.4 * smoothstep(0.4, 1.1, length(p)));
}
`,
  /* glsl */ `
vec3 paperLayer(vec3 c, vec2 uv, float x, float h, float ph, vec3 col) {
  float edge = h + 0.035 * sin(x * 3.1 + ph + uTime * 0.3) + 0.018 * sin(x * 7.3 - ph * 1.7 - uTime * 0.2);
  float d = uv.y - edge;
  c *= 1.0 - 0.25 * exp(-max(d, 0.0) * 70.0) * step(0.0, d);
  return mix(col * (0.96 + 0.04 * smoothstep(-0.2, 0.0, d)), c, smoothstep(-0.0015, 0.0015, d));
}
vec3 bgPaper(vec2 uv) {
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  vec3 c = mix(vec3(0.12, 0.47, 0.66), vec3(0.22, 0.63, 0.81), smoothstep(-0.7, 0.7, p.y + p.x * 0.3));
  float f1 = p.x * 0.8 + p.y;
  float f2 = p.x * 0.8 - p.y - 0.1;
  c *= 1.0 + 0.045 * sign(f1) * smoothstep(0.0, 0.6, abs(f1)) - 0.03 * step(0.0, f2);
  c += 0.05 * exp(-abs(f1) * 260.0) + 0.03 * exp(-abs(f2) * 260.0);
  return c * (0.965 + 0.05 * noise(vec3(uv * uRes / uDpr * 0.35, 1.0)));
}
`,
  /* glsl */ `
vec3 bgPrint(vec2 uv) {
  vec3 c = vec3(0.043, 0.20, 0.36);
  vec2 cell = floor((uv - 0.5) * uRes / uDpr / 120.0);
  float rv = clamp(uIn * 1.8 - (uv.x * 0.55 + (1.0 - uv.y) * 0.45) - hash(vec3(cell, 3.0)) * 0.25, 0.0, 1.0);
  c = mix(c, vec3(0.55, 0.80, 0.95), 0.11 * gridLine(uv, 24.0, 1.0) * rv);
  c = mix(c, vec3(0.70, 0.88, 1.0), 0.24 * gridLine(uv, 120.0, 1.0) * rv);
  c *= 1.0 - 0.32 * smoothstep(0.3, 0.9, length(uv - 0.5));
  float s = fract(uTime * 0.11);
  return c + vec3(0.3, 0.6, 0.8) * 0.07 * exp(-abs(uv.y - (1.15 - s * 1.3)) * 50.0);
}
`
];
BG_FUNCS.push(/* glsl */ `
vec3 bgPlate(vec2 uv) {
  vec2 px = uv * uRes / uDpr;
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(asp, 1.0);
  float brush = noise(vec3(px.x * 0.004, px.y * 0.9, 2.0)) * 0.6 + noise(vec3(px.x * 0.02, px.y * 0.35, 5.0)) * 0.4;
  vec3 c = mix(vec3(0.70, 0.40, 0.37), vec3(0.94, 0.68, 0.60), smoothstep(1.0, -0.3, length(p - vec2(-0.35, 0.3))));
  c *= 0.92 + 0.12 * brush;
  float band = exp(-pow((p.y + p.x * 0.35 - sin(uTime * 0.25) * 0.35) * 3.0, 2.0));
  c += vec3(1.0, 0.86, 0.8) * band * 0.16;
  return c * (1.0 - 0.25 * smoothstep(0.5, 1.2, length(p)));
}
`);
const BG_NAMES = ['bgGlass', 'bgClay', 'bgInk', 'bgChrome', 'bgPaper', 'bgPrint', 'bgPlate'];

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
