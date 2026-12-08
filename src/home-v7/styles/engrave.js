// Engraving: no 3D letters. The headline is cut into a brushed copper plate.
// Each letter's tool traces the outline, then cuts hatch lines back and forth with a spark;
// the cut letters sit embossed in the plate. It leaves by being polished away.
import { Mesh, PlaneGeometry, ShaderMaterial, CanvasTexture, LinearFilter, Vector2, Vector4 } from 'three';
import { COMMON } from '../shaders.js';
import { loadFont, placeLetters, MAX_LETTERS } from '../text.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const FRAG = COMMON + /* glsl */ `
uniform sampler2D uMask;
uniform vec2 uTexSize;
uniform vec2 uPlate;
uniform float uSpacing;
uniform float uCut[${MAX_LETTERS}];
uniform float uLeave[${MAX_LETTERS}];
uniform vec4 uBox[${MAX_LETTERS}];
varying vec2 vUv;
void main() {
  vec4 m = texture2D(uMask, vUv);
  float idf = texelFetch(uMask, ivec2(vUv * uTexSize), 0).b * 255.0;
  int id = int(idf + 0.5) - 1;
  if (id < 0 || m.g < 0.03) discard;
  float cut = uCut[id];
  float leave = uLeave[id];
  vec4 box = uBox[id];
  vec2 w = vUv * uPlate;
  vec2 lp = (w - box.xy) / (box.zw - box.xy);
  vec2 L = normalize(vec2(-0.6, 0.8));

  // Emboss: the letter is pressed into the plate, lit from the top left.
  vec2 px = 1.0 / uTexSize;
  float gx = texture2D(uMask, vUv + vec2(px.x * 2.0, 0.0)).g - texture2D(uMask, vUv - vec2(px.x * 2.0, 0.0)).g;
  float gy = texture2D(uMask, vUv + vec2(0.0, px.y * 2.0)).g - texture2D(uMask, vUv - vec2(0.0, px.y * 2.0)).g;
  float shade = dot(vec2(gx, gy), L) * 6.0;
  float press = smoothstep(0.05, 0.6, cut) * (1.0 - leave);
  vec3 col = shade > 0.0 ? vec3(0.25, 0.1, 0.1) : vec3(1.0, 0.9, 0.85);
  float alpha = clamp(abs(shade), 0.0, 1.0) * 0.55 * press;

  float inside = smoothstep(0.35, 0.65, m.r);
  vec3 floorC = vec3(0.40, 0.19, 0.18);
  vec3 bright = vec3(1.0, 0.9, 0.82);

  // Outline pass: a band just inside the edge, cut around the letter.
  float cutO = clamp(cut / 0.3, 0.0, 1.0);
  float ang = atan(lp.y - 0.5, lp.x - 0.5) / 6.2832 + 0.5;
  float band = inside * (1.0 - smoothstep(0.62, 0.8, m.g));
  float outlineDone = step(ang, cutO) * band;
  float litO = 0.5 + 0.5 * dot(normalize(vec2(gx, gy) + 1e-5), L);
  vec3 oc = mix(floorC, bright, litO);
  col = mix(col, oc, outlineDone);
  alpha = mix(alpha, 0.95, outlineDone);

  // Hatch pass: diagonal lines cut one after another, back and forth.
  float a = (w.x + w.y) / uSpacing;
  float aMin = (box.x + box.y) / uSpacing, aMax = (box.z + box.w) / uSpacing;
  float k = floor(a);
  float lines = aMax - aMin + 1.0;
  float b = w.x - w.y;
  float bMin = box.x - box.w, bMax = box.z - box.y;
  float bn = clamp((b - bMin) / (bMax - bMin), 0.0, 1.0);
  if (mod(k, 2.0) > 0.5) bn = 1.0 - bn;
  float tp = (k - aMin + bn) / lines;
  float cutH = clamp((cut - 0.25) / 0.75, 0.0, 1.0);
  float fa = fract(a);
  float aw = fwidth(a);
  float groove = 1.0 - smoothstep(0.2 - aw, 0.2 + aw, abs(fa - 0.5));
  float hatchDone = groove * step(tp, cutH) * inside * (1.0 - band);
  float lit = 0.5 + 0.5 * sign(fa - 0.5) * dot(normalize(vec2(1.0, 1.0)), L);
  col = mix(col, mix(floorC, bright, lit), hatchDone);
  alpha = mix(alpha, 0.95, hatchDone);

  // The tool: a hot spark at the cutting point.
  float dt = (cutH - tp) * lines;
  float spark = cutH > 0.0 && cutH < 1.0 ? smoothstep(0.9, 0.0, abs(dt - 0.1)) * inside * (0.5 + groove) * step(abs(k - floor(aMin + cutH * lines)), 1.5) : 0.0;
  float sparkO = cutO > 0.0 && cutO < 1.0 ? smoothstep(0.06, 0.0, abs(ang - cutO)) * inside : 0.0;
  float glow = max(spark, sparkO);
  col = mix(col, vec3(1.0, 0.97, 0.8), glow);
  alpha = max(alpha, glow);

  // Polished away: a soft sheen passes and the cut fades.
  float sheen = exp(-pow((lp.x - leave * 1.6 + 0.3) * 5.0, 2.0)) * step(0.001, leave) * (1.0 - leave);
  col += sheen * 0.4;
  alpha *= 1.0 - leave;
  gl_FragColor = vec4(col, alpha);
}
`;

export async function createEngrave(ctx) {
  const [roman, italic] = await Promise.all([loadFont('engrave'), loadFont('engrave-italic')]);
  const { letters } = placeLetters([roman, italic, roman], [1, 1.12, 1]);
  // Plate area: the headline bounds plus a margin.
  const pad = 0.5;
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const glyphPaths = letters.map((l) => {
    const g = l.font.data.glyphs[l.ch];
    const sc = l.size / l.font.data.resolution;
    const cmds = g.o.split(' ');
    const path = [];
    let i = 0;
    const pt = () => { const x = l.x + +cmds[i++] * sc, y = l.y + +cmds[i++] * sc; bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x); bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y); return [x, y]; };
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    const track = (p) => { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); return p; };
    while (i < cmds.length) {
      const c = cmds[i++];
      if (c === 'm' || c === 'l') path.push([c, track(pt())]);
      else if (c === 'q') { const end = track(pt()); const cp = pt(); path.push(['q', cp, end]); }
      else if (c === 'b') { const end = track(pt()); const c1 = pt(); const c2 = pt(); path.push(['b', c1, c2, end]); }
    }
    return { path, box, index: l.index, word: l.word };
  });
  bounds.minX -= pad; bounds.maxX += pad; bounds.minY -= pad; bounds.maxY += pad;
  const W = bounds.maxX - bounds.minX, H = bounds.maxY - bounds.minY;
  const cw = ctx.coarse ? 1400 : 2200;
  const ch = Math.round(cw * (H / W));
  const toPx = (p) => [((p[0] - bounds.minX) / W) * cw, ((bounds.maxY - p[1]) / H) * ch];
  const draw = (c2d, gp) => {
    c2d.beginPath();
    gp.path.forEach((s) => {
      if (s[0] === 'm') c2d.moveTo(...toPx(s[1]));
      else if (s[0] === 'l') c2d.lineTo(...toPx(s[1]));
      else if (s[0] === 'q') c2d.quadraticCurveTo(...toPx(s[1]), ...toPx(s[2]));
      else c2d.bezierCurveTo(...toPx(s[1]), ...toPx(s[2]), ...toPx(s[3]));
    });
    c2d.fill();
  };
  const canvas = (fn) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d', { willReadFrequently: true }); fn(g); return g.getImageData(0, 0, cw, ch).data; };
  const sharp = canvas((g) => { g.fillStyle = '#fff'; glyphPaths.forEach((gp) => draw(g, gp)); });
  const blurPx = Math.max(2, (0.05 / W) * cw);
  const maskCanvas = document.createElement('canvas'); maskCanvas.width = cw; maskCanvas.height = ch;
  const mg = maskCanvas.getContext('2d');
  mg.fillStyle = '#fff'; glyphPaths.forEach((gp) => draw(mg, gp));
  const soft = canvas((g) => { g.filter = `blur(${blurPx}px)`; g.drawImage(maskCanvas, 0, 0); });
  const ids = canvas((g) => { glyphPaths.forEach((gp) => { g.fillStyle = `rgb(0,0,${gp.index + 1})`; draw(g, gp); }); });
  const out = document.createElement('canvas'); out.width = cw; out.height = ch;
  const og = out.getContext('2d');
  const img = og.createImageData(cw, ch);
  for (let p = 0; p < cw * ch; p++) {
    img.data[p * 4] = sharp[p * 4 + 3];
    img.data[p * 4 + 1] = soft[p * 4 + 3];
    img.data[p * 4 + 2] = ids[p * 4 + 3] > 100 ? ids[p * 4 + 2] : 0;
    img.data[p * 4 + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  const tex = new CanvasTexture(out);
  tex.minFilter = LinearFilter; tex.magFilter = LinearFilter; tex.generateMipmaps = false; tex.flipY = true;

  const boxes = new Array(MAX_LETTERS).fill(0).map(() => [0, 0, 1, 1]);
  glyphPaths.forEach((gp) => { boxes[gp.index] = [gp.box[0] - bounds.minX, gp.box[1] - bounds.minY, gp.box[2] - bounds.minX, gp.box[3] - bounds.minY]; });
  const uniforms = {
    ...ctx.shared,
    uMask: { value: tex },
    uTexSize: { value: new Vector2(cw, ch) },
    uPlate: { value: new Vector2(W, H) },
    uSpacing: { value: ctx.coarse ? 0.075 : 0.05 },
    uCut: { value: new Array(MAX_LETTERS).fill(0) },
    uLeave: { value: new Array(MAX_LETTERS).fill(0) },
    uBox: { value: boxes.map((b) => new Vector4(...b)) },
  };
  const material = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false });
  const plane = new Mesh(new PlaneGeometry(W, H), material);
  plane.position.set(bounds.minX + W / 2, bounds.minY + H / 2, 0);
  const words = [0, 1, 2].map((w) => glyphPaths.filter((gp) => gp.word === w));
  const items = glyphPaths.map((gp) => ({ letter: letters[gp.index], pivot: [(gp.box[0] + gp.box[2]) / 2, (gp.box[1] + gp.box[3]) / 2, 0], half: (gp.box[3] - gp.box[1]) / 2 }));
  return {
    key: 'engrave', name: 'Engraving', tone: 'dark', bg: 6, bgMode: 4, root: plane, items, materials: [material], flat: true,
    reset() { uniforms.uCut.value.fill(1); uniforms.uLeave.value.fill(0); },
    // "experiences" is cut by many heads at once; the other words letter by letter, one tool moving along.
    enter(w, u) {
      const list = words[w];
      list.forEach((gp, i) => {
        const n = list.length;
        const start = w === 1 ? (i / n) * 0.15 : (i / n) * 0.55;
        const span = w === 1 ? 0.85 : 0.45;
        uniforms.uCut.value[gp.index] = Math.min(1, Math.max(0, (u - start) / span));
        uniforms.uLeave.value[gp.index] = 0;
      });
    },
    exit(w, u) { words[w].forEach((gp, i) => { uniforms.uLeave.value[gp.index] = Math.min(1, Math.max(0, (u - i * 0.02) / 0.8)); }); },
  };
}
