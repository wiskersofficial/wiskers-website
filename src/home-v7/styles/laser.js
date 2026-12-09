// Laser cut: the letters are cut from a sheet of finished birch plywood on a joiner's bench. The layout is
// pencilled on the board first (guide lines through every line of type, dimensions and notes); a hand plane
// rests on a freshly planed strip with its shavings, a chisel and a carpenter's pencil lie nearby. The sheet
// slams up out of the storm; one head per word cuts the letters, each head only a red-hot glow running along
// its kerf, the first cut on each word struck by the storm's last bolt. The cut pieces knock loose and fall,
// leaving real holes through the board: you see its charred plies all the way down to the glowing bed.
// Leaves in place: the lights go down, the kerfs glow, the hologram prints up out of the cuts and the board
// dissolves into the dark of the hologram table.
import {
  Mesh, Object3D, ShaderMaterial, ShapeGeometry, ExtrudeGeometry, PlaneGeometry, Vector3, Points, BufferGeometry,
  BufferAttribute, AdditiveBlending, NormalBlending, Sprite, SpriteMaterial, CanvasTexture, TextureLoader,
  MirroredRepeatWrapping, Vector2, MeshBasicMaterial, BackSide, DoubleSide, AlwaysStencilFunc, NotEqualStencilFunc,
  ReplaceStencilOp, KeepStencilOp, DirectionalLight, HemisphereLight, PMREMGenerator, Float32BufferAttribute,
  CatmullRomCurve3, LinearFilter,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { getBase, rng, MAX_LETTERS } from '../text.js';

const HEX = /* glsl */ `
vec2 hexCell(vec2 p) {
  const vec2 sz = vec2(1.0, 1.7320508);
  vec2 a = mod(p, sz) - sz * 0.5;
  vec2 b = mod(p - sz * 0.5, sz) - sz * 0.5;
  return dot(a, a) < dot(b, b) ? a : b;
}
// Looking down a hole onto the cutter's honeycomb bed: dark, with warm light glowing up through the cells.
vec3 bed(vec2 p, float warm) {
  vec2 g = abs(hexCell(p * 3.2));
  float d = max(dot(g, normalize(vec2(1.0, 1.7320508))), g.x);
  float edge = smoothstep(0.40, 0.48, d);
  vec3 c = vec3(0.05, 0.03, 0.03);
  c += vec3(0.42, 0.28, 0.22) * edge * (0.45 + 0.55 * warm);
  c += vec3(1.0, 0.42, 0.22) * (1.0 - edge) * (0.08 + 0.14 * warm);
  return c;
}
`;

const SHEET_VERT = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SHEET_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform sampler2D uPencil;
uniform vec4 uPencilBox;
uniform vec2 uView;
uniform float uOffY;
uniform vec2 uStrip;
uniform float uAlpha;
uniform float uDim;
uniform float uSpill;
varying vec2 vP;
void main() {
  // View space: centred on the screen, so marks sit where they read best.
  vec2 v = vec2(vP.x, vP.y + uOffY);
  vec3 wood = texture2D(uTex, v / 7.0 + vec2(0.13, 0.31)).rgb;
  vec3 fine = texture2D(uTex, v / 2.2 + vec2(0.71, 0.05)).rgb;
  wood = mix(wood, wood * (0.9 + 0.2 * fine.r), 0.6);
  wood *= vec3(0.99, 0.85, 0.66);
  // The planed strip: fresh pale wood, long straight streaks, a small step down at its edges.
  float inStrip = step(uStrip.x, v.y) * step(v.y, uStrip.y);
  float streak = 0.5 + 0.5 * sin(v.y * 140.0 + sin(v.x * 0.7) * 2.0);
  vec3 planed = mix(wood, vec3(0.98, 0.86, 0.68), 0.55) * (0.95 + 0.08 * streak);
  vec3 c = mix(wood, planed, inStrip);
  // The cut step: a crisp shadow under the top edge, a lit lip along the bottom edge.
  c *= 1.0 - 0.32 * exp(-max(uStrip.y - v.y, 0.0) * 70.0) * inStrip;
  c += vec3(0.25, 0.2, 0.14) * exp(-max(v.y - uStrip.x, 0.0) * 160.0) * inStrip;
  c *= 1.0 - 0.3 * exp(-max(uStrip.x - v.y, 0.0) * 120.0) * step(v.y, uStrip.x);
  // Soft studio light from the top left and a broad satin sheen from the finish.
  float lit = 0.84 + 0.16 * smoothstep(-1.2, 1.0, v.y / uView.y - v.x / uView.x * 0.4);
  c *= lit;
  float sheen = exp(-pow((v.x / uView.x * 0.55 + v.y / uView.y * 0.85 - 0.25) * 1.7, 2.0));
  c += vec3(1.0, 0.9, 0.76) * sheen * mix(0.09, 0.15, inStrip);
  // A clear satin finish: a faint mirror streak of the studio window.
  c += vec3(1.0, 0.95, 0.88) * 0.05 * smoothstep(0.08, 0.0, abs(v.x / uView.x * 0.3 - v.y / uView.y * 0.9 + 0.55));
  c *= 1.0 - 0.32 * smoothstep(0.6, 1.4, length(v / uView));
  // Pencil: graphite sits on top of the grain and catches a little light.
  vec2 pu = (v - uPencilBox.xy) / uPencilBox.zw;
  float pen = texture2D(uPencil, pu).a * step(0.0, pu.x) * step(pu.x, 1.0) * step(0.0, pu.y) * step(pu.y, 1.0);
  c = mix(c, vec3(0.26, 0.25, 0.27), pen * 0.62);
  c *= 1.0 - 0.55 * uDim;
  // The hologram's light spills across the board as it prints.
  vec2 hq = v / vec2(uView.x * 0.85, uView.y * 0.5);
  c += vec3(0.12, 0.32, 0.42) * uSpill * exp(-dot(hq, hq) * 1.4);
  gl_FragColor = vec4(c, uAlpha);
}
`;

const PIECE_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
// Laser-cut plywood edge: charred dark brown, the plies just showing through.
const PLY = /* glsl */ `
vec3 plyEdge(float depth01, float hot) {
  float band = step(0.5, fract(depth01 * 5.0));
  vec3 c = mix(vec3(0.16, 0.09, 0.05), vec3(0.22, 0.13, 0.07), band);
  c = mix(c, vec3(0.07, 0.04, 0.025), 0.45 + 0.3 * exp(-depth01 * 6.0));
  return mix(c, vec3(1.0, 0.42, 0.16), hot * 0.75);
}
`;
const PIECE_FRAG = PLY + /* glsl */ `
uniform sampler2D uTex;
uniform float uHot;
uniform vec2 uAt;
uniform float uT;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vec3 N = normalize(vN);
  float front = smoothstep(0.6, 0.9, abs(N.z));
  vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
  vec3 wood = texture2D(uTex, (vP.xy + uAt) / 7.0 + vec2(0.13, 0.31)).rgb * vec3(1.04, 0.97, 0.9) * (0.72 + 0.32 * max(dot(N, L), 0.0));
  vec3 side = plyEdge(clamp(-vP.z / uT, 0.0, 1.0), uHot) * (0.7 + 0.4 * max(dot(N, L), 0.0));
  gl_FragColor = vec4(mix(side, wood, front), 1.0);
}
`;
// The inside walls of a cut letter, seen through the hole.
const WALL_FRAG = PLY + /* glsl */ `
uniform float uT;
uniform float uFront;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vec3 N = -normalize(vN);
  vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
  float d = clamp((uFront - vP.z) / uT, 0.0, 1.0);
  vec3 c = plyEdge(d, 0.0) * (0.55 + 0.6 * max(dot(N, L), 0.0));
  c *= 1.0 - 0.45 * d;
  gl_FragColor = vec4(c, 1.0);
}
`;
const BED_VERT = /* glsl */ `
attribute float aLetter;
varying float vL; varying vec2 vP;
void main() { vL = aLetter; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const BED_FRAG = HEX + /* glsl */ `
uniform float uWarm[${MAX_LETTERS}];
uniform vec2 uAt[${MAX_LETTERS}];
varying float vL; varying vec2 vP;
void main() {
  int i = int(vL + 0.5);
  gl_FragColor = vec4(bed(vP + uAt[i] + vec2(0.0, 0.05), 0.6 + 0.4 * uWarm[i]), 1.0);
}
`;
const PART_VERT = /* glsl */ `
attribute float aLife;
attribute float aKind;
uniform float uDpr;
varying float vLife; varying float vKind;
void main() {
  vLife = aLife; vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float s = aKind > 0.5 ? (10.0 + 28.0 * (1.0 - aLife)) : (1.0 + 1.8 * aLife);
  gl_PointSize = s * (38.0 / -mv.z) * uDpr;
  gl_Position = projectionMatrix * mv;
}
`;
const PART_FRAG = /* glsl */ `
varying float vLife; varying float vKind;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vLife <= 0.0) discard;
  if (vKind > 0.5) { gl_FragColor = vec4(vec3(0.42, 0.38, 0.36), (1.0 - d * 2.0) * (1.0 - d * 2.0) * vLife * 0.2); return; }
  gl_FragColor = vec4(mix(vec3(1.0, 0.35, 0.15), vec3(1.0, 0.95, 0.75), vLife), (1.0 - d * 2.0) * vLife);
}
`;
// Shavings: thin curls of pale wood, lit on both sides, a little translucent at the edges.
const SHAVE_VERT = /* glsl */ `
attribute vec2 aUv;
varying vec3 vN; varying vec2 vUv; varying vec3 vW;
void main() { vUv = aUv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vW = position; gl_Position = projectionMatrix * mv; }
`;
const SHAVE_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform float uDim;
uniform float uAlpha;
varying vec3 vN; varying vec2 vUv; varying vec3 vW;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
  vec3 w = texture2D(uTex, vec2(vUv.x * 0.6, vUv.y * 0.05) + vec2(0.3, 0.2)).rgb;
  w = mix(w * vec3(1.0, 0.86, 0.66), vec3(0.97, 0.84, 0.63), 0.55);
  float edge = smoothstep(0.0, 0.18, min(vUv.y, 1.0 - vUv.y));
  // Thin shavings glow a little where light comes through them.
  vec3 c = w * (0.82 + 0.38 * abs(dot(N, L))) * (0.88 + 0.12 * edge) + vec3(0.12, 0.07, 0.02) * (1.0 - edge);
  gl_FragColor = vec4(c * (1.0 - 0.55 * uDim), uAlpha);
}
`;
const SHADOW_FRAG = /* glsl */ `
uniform float uOpacity;
varying vec2 vUv;
void main() { vec2 p = (vUv - 0.5) * 2.0; float d = dot(p, p); gl_FragColor = vec4(0.12, 0.07, 0.03, exp(-d * 3.0) * uOpacity); }
`;
const UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,250,235,1)'); r.addColorStop(0.15, 'rgba(255,150,90,0.9)'); r.addColorStop(0.45, 'rgba(255,60,40,0.35)'); r.addColorStop(1, 'rgba(255,40,30,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

const MORPH = 0.2;
const CUT = 0.45; // part of each letter's morph spent cutting; the rest is the piece knocking loose and falling out
const T = 0.2; // thickness of the board
const ZS = -0.06; // the board's face, in letter space
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);

// The pencilled layout, drawn from the real letter positions: guide lines through each line of type,
// the block's width dimensioned, a centre line, ticks, and a few workshop notes.
function drawPencil(letters, box, gy, narrow) {
  const W = 2048, H = Math.round(2048 * (box.h / box.w));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const r = rng(5);
  const X = (x) => ((x - box.x) / box.w) * W, Y = (y) => H - ((y + gy - box.y) / box.h) * H;
  const stroke = (pts, a = 0.55, w = 2.2) => {
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      pts.forEach(([x, y], k) => { const jx = (r() - 0.5) * 1.6, jy = (r() - 0.5) * 1.6; k ? g.lineTo(X(x) + jx, Y(y) + jy) : g.moveTo(X(x) + jx, Y(y) + jy); });
      g.strokeStyle = `rgba(0,0,0,${a * (pass ? 0.5 : 1)})`; g.lineWidth = w * (pass ? 0.7 : 1); g.stroke();
    }
  };
  g.lineCap = 'round';
  const lines = [0, 1, 2].map((w) => letters.filter((l) => l.word === w));
  const ext = (ls) => ({ x0: Math.min(...ls.map((l) => l.pivot[0] - l.halfW)), x1: Math.max(...ls.map((l) => l.pivot[0] + l.halfW)), y0: Math.min(...ls.map((l) => l.pivot[1] - l.half)), y1: Math.max(...ls.map((l) => l.pivot[1] + l.half)) });
  const all = ext(letters);
  lines.forEach((ls) => {
    const e = ext(ls);
    const base = Math.min(...ls.filter((l) => !'gpyq'.includes(l.ch)).map((l) => l.pivot[1] - l.half));
    stroke([[all.x0 - 1.1, base], [all.x1 + 1.0, base]], 0.6, 2.2);
    stroke([[e.x0 - 0.5, e.y1 + 0.04], [e.x1 + 0.7, e.y1 + 0.04]], 0.32, 1.6);
    // Ticks where each letter starts.
    ls.forEach((l) => stroke([[l.pivot[0] - l.halfW, base - 0.08], [l.pivot[0] - l.halfW, base - 0.2]], 0.4, 1.6));
  });
  // Width dimension above the block, with arrows and a figure (not on a phone, where it would crowd the type).
  if (narrow) { const t = new CanvasTexture(cv); t.minFilter = LinearFilter; t.anisotropy = 8; return t; }
  const dy = all.y1 + 0.45;
  stroke([[all.x0, all.y1 + 0.1], [all.x0, dy + 0.15]], 0.4); stroke([[all.x1, all.y1 + 0.1], [all.x1, dy + 0.15]], 0.4);
  stroke([[all.x0, dy], [all.x1, dy]], 0.45);
  [[all.x0, 1], [all.x1, -1]].forEach(([x, s]) => stroke([[x + s * 0.18, dy + 0.07], [x, dy], [x + s * 0.18, dy - 0.07]], 0.5));
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.font = `italic 600 ${Math.round(H * 0.032)}px "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive`;
  g.textAlign = 'center';
  g.fillText('1200', X((all.x0 + all.x1) / 2), Y(dy) - H * 0.012);
  // Centre line.
  stroke([[0, all.y0 - 0.5], [0, all.y0 - 0.15]], 0.35, 1.6); stroke([[0, dy + 0.3], [0, dy + 0.55]], 0.35, 1.6);
  // Notes.
  g.save();
  g.translate(X(all.x1 - 0.2), Y(all.y0 - 0.5)); g.rotate(-0.04); g.textAlign = 'right';
  g.fillText('6mm birch ply', 0, 0);
  g.font = `italic 600 ${Math.round(H * 0.026)}px "Bradley Hand", "Segoe Print", cursive`;
  g.fillText('kerf 0.2 · 3 passes', 0, H * 0.04);
  g.restore();
  g.save();
  g.translate(X(all.x0 - 0.9), Y(all.y1 + 0.25)); g.rotate(-0.04); g.textAlign = 'left';
  g.fillText('× 3 lines, centred', 0, 0);
  g.restore();
  const t = new CanvasTexture(cv);
  t.minFilter = LinearFilter; t.anisotropy = 8;
  return t;
}

// A shaving: a thin ribbon wound into a loose spiral.
function shavingGeo(r, len, width) {
  const segs = 46, pos = [], uv = [], idx = [];
  const turns = 0.9 + r() * 0.9, r0 = len * (0.07 + r() * 0.05), grow = len * (0.05 + r() * 0.05);
  for (let s = 0; s <= segs; s++) {
    const u = s / segs, a = u * turns * Math.PI * 2;
    const rad = r0 + grow * u * turns;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad, z = u * width * 0.35;
    pos.push(x, y, z - width / 2, x, y, z + width / 2);
    uv.push(u, 0, u, 1);
  }
  for (let s = 0; s < segs; s++) { const a = s * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aUv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export async function createLaser(ctx) {
  const letters = await getBase();
  const tex = await new TextureLoader().loadAsync('/hero/tex/plywood.webp');
  tex.wrapS = tex.wrapT = MirroredRepeatWrapping;
  const root = new Object3D();
  const lineMats = [];
  const mk = (w, color, op, extra = {}) => { const m = new LineMaterial({ color, linewidth: w, transparent: true, opacity: op, depthWrite: false, ...extra }); m.resolution.copy(ctx.lineRes); lineMats.push(m); return m; };
  const glowTex = glowTexture();

  // The sheet, on a hinge along its bottom edge so it can slam up into place and tip back into the desk.
  const sheetU = { uTex: { value: tex }, uPencil: { value: null }, uPencilBox: { value: [0, 0, 1, 1] }, uView: { value: [7, 4] }, uOffY: { value: 0 }, uStrip: { value: [0, 0] }, uAlpha: { value: 1 }, uDim: { value: 0 }, uSpill: { value: 0 } };
  const sheetMat = new ShaderMaterial({
    vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, uniforms: sheetU,
    // Wherever a letter has been cut out, the stencil keeps the board from drawing: a real hole.
    stencilWrite: true, stencilRef: 1, stencilFunc: NotEqualStencilFunc, stencilWriteMask: 0x00, stencilFail: KeepStencilOp, stencilZPass: KeepStencilOp,
  });
  const sheet = new Mesh(new PlaneGeometry(1, 1), sheetMat);
  sheet.frustumCulled = false;
  sheet.renderOrder = -5;
  const hinge = new Object3D();
  hinge.add(sheet);
  root.add(hinge);
  // Everything on the board rides the hinge with it.
  const onBoard = new Object3D();
  hinge.add(onBoard);
  const cuts = new Object3D();
  onBoard.add(cuts);
  const props = new Object3D();
  onBoard.add(props);
  let hingeY = 0;
  function layout() {
    const { dist, tanV, aspect, gy } = ctx.view;
    const hh = dist * tanV, hw = hh * aspect;
    hingeY = -gy - hh * 1.6;
    hinge.position.set(0, hingeY, ZS);
    onBoard.position.set(0, -hingeY, -ZS);
    const Wd = hw * 4, Hd = hh * 5;
    sheet.geometry.dispose();
    sheet.geometry = new PlaneGeometry(Wd, Hd).translate(0, Hd / 2, 0);
    sheetU.uView.value = [hw, hh];
    sheetU.uOffY.value = hingeY + gy;
    const narrow = aspect < 0.9;
    sheetU.uStrip.value = narrow ? [-hh * 0.62, -hh * 0.5] : [-hh * 0.63, -hh * 0.45];
    const box = { x: -hw * 1.1, y: -hh * 1.1, w: hw * 2.2, h: hh * 2.2 };
    sheetU.uPencil.value?.dispose();
    sheetU.uPencil.value = drawPencil(letters, box, gy, narrow);
    sheetU.uPencilBox.value = [box.x, box.y, box.w, box.h];
    placeProps(hw, hh, gy, narrow);
  }

  // Cut letters: a stencil mask per hole, the board's inner walls, and the bed far below.
  const maskMat = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp });
  const wallMat = new ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: WALL_FRAG, side: BackSide, uniforms: { uT: { value: T }, uFront: { value: ZS } } });
  const capOff = new MeshBasicMaterial({ visible: false });
  const bedU = { uWarm: { value: new Array(MAX_LETTERS).fill(0) }, uAt: { value: Array.from({ length: MAX_LETTERS }, () => new Vector2()) } };
  const bedMat = new ShaderMaterial({ vertexShader: BED_VERT, fragmentShader: BED_FRAG, uniforms: bedU });
  const pieceMats = [];
  const items = letters.map((l) => {
    bedU.uAt.value[l.index].set(l.pivot[0], l.pivot[1]);
    const seg = [], path = [];
    l.contours(10).forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) { const a = new Vector3(pts[i].x, pts[i].y, ZS + 0.005), b = new Vector3(pts[i + 1].x, pts[i + 1].y, ZS + 0.005); seg.push(a.x, a.y, a.z, b.x, b.y, b.z); path.push([a, b]); } });
    const geo = new LineSegmentsGeometry().setPositions(seg);
    // The charred kerf left behind the head, and the red-hot line glowing behind it while it cuts.
    const burnt = new LineSegments2(geo, mk(2.2, 0x2a150b, 0.9, { dashed: true, gapSize: 1e5, dashSize: 0 }));
    burnt.computeLineDistances();
    const hot = new LineSegments2(geo, mk(3.4, 0xff5a2c, 0, { dashed: true, gapSize: 1e5, dashSize: 0, blending: AdditiveBlending }));
    const ends = geo.attributes.instanceDistanceEnd;
    const total = ends.getX(ends.count - 1);
    const pm = new ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, uniforms: { uTex: { value: tex }, uHot: { value: 1 }, uAt: { value: [l.pivot[0], l.pivot[1]] }, uT: { value: T } } });
    pieceMats.push(pm);
    const pg = new ExtrudeGeometry(l.shapes, { depth: T, curveSegments: 6, bevelEnabled: false });
    pg.translate(0, 0, ZS - T);
    const piece = new Mesh(pg, pm);
    const pieceHolder = new Object3D();
    pieceHolder.add(piece);
    const sg = new ShapeGeometry(l.shapes, 8);
    const mask = new Mesh(sg, maskMat);
    mask.position.z = ZS;
    mask.renderOrder = -7;
    const wg = new ExtrudeGeometry(l.shapes, { depth: T + 0.32, curveSegments: 8, bevelEnabled: false });
    wg.translate(0, 0, ZS - T - 0.32);
    const walls = new Mesh(wg, [capOff, wallMat]);
    const bg = new ShapeGeometry(l.shapes, 8);
    bg.setAttribute('aLetter', new BufferAttribute(new Float32Array(bg.attributes.position.count).fill(l.index), 1));
    const bedMesh = new Mesh(bg, bedMat);
    bedMesh.position.z = ZS - T - 0.31;
    const head = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
    head.scale.setScalar(0.75);
    const halo = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0.35 }));
    halo.scale.setScalar(2.2);
    [head, halo].forEach((o) => { o.visible = false; o.frustumCulled = false; o.renderOrder = 15; });
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(mask, walls, bedMesh, burnt, hot, pieceHolder, halo, head);
    cuts.add(holder);
    return { holder, pieceHolder, piece, mask, walls, bedMesh, burnt, hot, total, path, head, halo, letter: l, half: l.half, pivot: l.pivot, spin: Math.sin(l.index * 7.7) };
  });

  // Tools on the bench: Meshy models, lit by a soft studio room.
  const pmrem = new PMREMGenerator(ctx.renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const hemi = new HemisphereLight(0xfff4e6, 0x3a2a1c, 1.4);
  props.add(hemi);
  const key = new DirectionalLight(0xfff1df, 2.2);
  key.position.set(-3, 4, 5);
  props.add(key, key.target);
  const shadowMat = (o) => new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false, uniforms: { uOpacity: { value: o } } });
  const tools = {};
  const loader = new GLTFLoader();
  await Promise.all(['plane', 'chisel', 'pencil'].map(async (name) => {
    try {
      const gltf = await loader.loadAsync(`/hero/objects/bench/${name}.glb`);
      const obj = gltf.scene;
      obj.traverse((o) => {
        if (!o.isMesh) return;
        o.material.envMap = env; o.material.envMapIntensity = 0.9;
        // The Meshy plane comes out a toy yellow: knock it back to oiled beech.
        if (name === 'plane') o.material.color.setRGB(0.74, 0.66, 0.56);
        ['map', 'emissiveMap'].forEach((k) => { if (o.material[k]) o.material[k].colorSpace = ''; });
        o.frustumCulled = false;
      });
      const holder = new Object3D();
      const shadow = new Mesh(new PlaneGeometry(1, 1), shadowMat(0.55));
      holder.add(shadow, obj);
      props.add(holder);
      tools[name] = { holder, obj, shadow };
    } catch { /* a missing tool is skipped */ }
  }));
  // Shavings.
  const shaveMat = new ShaderMaterial({ vertexShader: SHAVE_VERT, fragmentShader: SHAVE_FRAG, side: DoubleSide, uniforms: { uTex: { value: tex }, uDim: sheetU.uDim, uAlpha: { value: 1 } } });
  const shavings = [];
  const sr = rng(23);
  for (let k = 0; k < 11; k++) {
    const m = new Mesh(shavingGeo(sr, 1, 0.34 + sr() * 0.2), shaveMat);
    m.rotation.set(sr() * 0.8 - 0.4, sr() * 0.8 - 0.4, sr() * Math.PI * 2);
    m.userData = { u: sr(), v: sr(), s: 0.45 + sr() * 0.55 };
    props.add(m);
    shavings.push(m);
  }
  const tally = new LineSegments2(new LineSegmentsGeometry(), mk(2.0, 0x3a3a40, 0.75, { dashed: true, gapSize: 1e5, dashSize: 0 }));
  tally.renderOrder = 2;
  props.add(tally);
  let tallyPts = [], tallyEnds = [], tallyStarts = [], pencilLen = 1, tipSign = 1;
  const pencilRest = new Vector2(), plane0 = new Vector3();
  const tallyState = { shown: 0, target: 0 };
  // The Meshy pencil's sharpened end is at its local -x.
  tipSign = -1;
  function placeProps(hw, hh, gy, narrow) {
    const at = (x, y) => [x, y - gy]; // view space to letter space
    const put = (t, [x, y], len, rot, lift) => {
      if (!t) return;
      const s = len / 1.9; // Meshy models are about 1.9 long
      t.obj.scale.setScalar(s);
      t.obj.rotation.set(Math.PI / 2, 0, 0);
      t.holder.position.set(x, y, ZS + lift * s);
      t.holder.rotation.set(0, 0, rot);
      t.shadow.scale.set(len * 1.08, len * 0.32, 1);
      t.shadow.position.set(len * 0.03, -len * 0.04, -lift * s + 0.004);
    };
    const strip = sheetU.uStrip.value;
    const sy = (strip[0] + strip[1]) / 2;
    // The plane works the left end of the planed strip and its shavings spill towards the middle, clear of
    // the notes on the right; the chisel lies at the left edge; the pencil keeps a tally at the top right.
    if (narrow) {
      put(tools.plane, at(-hw * 0.4, sy), hw * 0.7, 0.04, 0.0);
      put(tools.chisel, at(hw * 0.55, -hh * 0.36), hw * 0.75, 0.2, 0.0);
    } else {
      put(tools.plane, at(-hw * 0.5, sy + hh * 0.01), hh * 0.5, 0.04, 0.0);
      put(tools.chisel, at(hw * 0.87, hh * 0.12), hh * 0.62, -1.3, 0.0);
    }
    plane0.copy(tools.plane?.holder.position || plane0);
    const px = narrow ? -hw * 0.05 : -hw * 0.22;
    shavings.forEach((m) => {
      const { u, v, s } = m.userData;
      const sz = (narrow ? hw * 0.4 : hh * 0.42) * s;
      m.scale.setScalar(sz);
      m.userData.size = sz;
      const [x, y] = at(px + u * (narrow ? hw * 0.35 : hw * 0.35), sy + (v - 0.5) * (strip[1] - strip[0]) * 1.3);
      m.position.set(x, y, ZS + sz * 0.1);
    });
    // The tally: one pencil stroke for every letter cut. What gets made is counted.
    const ls = letters;
    const x0 = Math.min(...ls.map((l) => l.pivot[0] - l.halfW)), y1 = Math.max(...ls.map((l) => l.pivot[1] + l.half));
    const line3 = ls.filter((l) => l.word === 2);
    const l3x0 = Math.min(...line3.map((l) => l.pivot[0] - l.halfW)), l3y = line3.reduce((a, l) => a + l.pivot[1], 0) / line3.length;
    const mark = narrow ? 0.09 : 0.06, gap = narrow ? 0.2 : 0.13, hgt = narrow ? 0.42 : 0.32;
    const groups = Math.ceil(ls.length / 5);
    const width = groups * (mark * 4 + gap);
    // Desktop: out to the left of "at scale", towards the edge. Phone: above the headline, left of centre.
    const ox = narrow ? -width / 2 - 0.6 : x0 - 0.85, oy = narrow ? y1 + 0.75 : l3y + 0.05;
    const seg = [];
    tallyPts = [];
    const tr = rng(41);
    for (let n = 0; n < ls.length; n++) {
      const gi = Math.floor(n / 5), j = n % 5;
      const gx = ox + gi * (mark * 4 + gap);
      let a, b;
      if (j < 4) { a = [gx + j * mark + (tr() - 0.5) * 0.02, oy - hgt / 2]; b = [gx + j * mark + 0.02 + (tr() - 0.5) * 0.02, oy + hgt / 2]; }
      else { a = [gx - mark * 0.6, oy - hgt * 0.3]; b = [gx + mark * 3.6, oy + hgt * 0.25]; }
      seg.push(a[0], a[1], ZS + 0.004, b[0], b[1], ZS + 0.004);
      tallyPts.push([a, b]);
    }
    tally.geometry.dispose();
    tally.geometry = new LineSegmentsGeometry().setPositions(seg);
    tally.computeLineDistances();
    const ends = tally.geometry.attributes.instanceDistanceEnd;
    tallyEnds = Array.from({ length: ends.count }, (_, k) => ends.getX(k));
    tallyStarts = Array.from({ length: ends.count }, (_, k) => tally.geometry.attributes.instanceDistanceStart.getX(k));
    pencilLen = narrow ? hw * 0.6 : hh * 0.5;
    pencilRest.set(ox - 0.15, oy - hgt * 0.75);
    placePencil(pencilRest.x, pencilRest.y, 2.75, 0);
  }
  // The pencil, placed by its sharpened tip.
  function placePencil(x, y, rot, lift) {
    const t = tools.pencil;
    if (!t) return;
    const len = pencilLen, s = len / 1.9;
    t.obj.scale.setScalar(s);
    t.obj.rotation.set(Math.PI / 2, 0, 0);
    const half = len / 2 * tipSign;
    t.holder.rotation.set(0, 0, rot);
    t.holder.position.set(x - Math.cos(rot) * half, y - Math.sin(rot) * half, ZS + lift);
    t.shadow.scale.set(len * 1.08, len * 0.32, 1);
    t.shadow.position.set(len * 0.03 + lift * 0.4, -len * 0.04 - lift * 0.4, -lift + 0.004);
    t.shadow.material.uniforms.uOpacity.value = 0.55 * (1 - lift * 2) * (sheetU.uAlpha.value);
  }
  // Sparks and smoke from the cutting heads.
  const PARTS = 420;
  const sPos = new Float32Array(PARTS * 3), sVel = new Float32Array(PARTS * 3), sLife = new Float32Array(PARTS), sKind = new Float32Array(PARTS);
  const sGeo = new BufferGeometry();
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3));
  sGeo.setAttribute('aLife', new BufferAttribute(sLife, 1));
  sGeo.setAttribute('aKind', new BufferAttribute(sKind, 1));
  const parts = new Points(sGeo, new ShaderMaterial({ vertexShader: PART_VERT, fragmentShader: PART_FRAG, transparent: true, blending: NormalBlending, depthWrite: false, uniforms: { uDpr: ctx.shared.uDpr } }));
  parts.frustumCulled = false;
  parts.renderOrder = 16;
  cuts.add(parts);
  let sNext = 0;
  const emit = (p, count, kind) => {
    for (let k = 0; k < count; k++) {
      const j = sNext; sNext = (sNext + 1) % PARTS;
      sPos[j * 3] = p.x; sPos[j * 3 + 1] = p.y; sPos[j * 3 + 2] = p.z + 0.02;
      const a = Math.random() * Math.PI * 2, s = kind ? 0.2 + Math.random() * 0.3 : 1.0 + Math.random() * 2.2;
      sVel[j * 3] = Math.cos(a) * s; sVel[j * 3 + 1] = kind ? 0.5 + Math.random() * 0.5 : Math.abs(Math.sin(a)) * s * 0.7 + 0.6; sVel[j * 3 + 2] = Math.random() * (kind ? 0.4 : 2.0);
      sLife[j] = 1; sKind[j] = kind;
    }
  };

  const tmp = new Vector3();
  const headAt = (it, d) => {
    let acc = 0;
    for (const [a, b] of it.path) { const len = a.distanceTo(b); if (acc + len >= d) return tmp.lerpVectors(a, b, (d - acc) / Math.max(len, 1e-6)); acc += len; }
    return tmp.copy(it.path[it.path.length - 1][1]);
  };
  const cutting = new Set();
  const warm = bedU.uWarm.value;
  let firsts = new Set();
  const bolted = new Set();
  const boltAt = new Vector3();
  function setCut(it, k, now) {
    it.burnt.material.dashSize = k * it.total * 1.001;
    it.hot.material.dashSize = k * it.total * 1.001;
    const on = k > 0 && k < 1;
    it.head.visible = it.halo.visible = on;
    if (on) {
      const h = headAt(it, k * it.total);
      it.head.position.copy(h);
      it.halo.position.copy(h);
      it.halo.material.opacity = 0.3 + 0.08 * Math.sin(performance.now() * 0.05);
      cutting.add(it);
      // The first cut on each word is struck by the storm's last bolt: lightning becomes the cut.
      if (now && firsts.has(it.letter.index) && !bolted.has(it.letter.word) && ctx.bolt) {
        bolted.add(it.letter.word);
        root.updateMatrixWorld();
        ctx.bolt(boltAt.copy(h).applyMatrix4(it.holder.matrixWorld), now);
      }
    } else cutting.delete(it);
  }
  // A hole is open once its piece has knocked loose.
  const setOpen = (it, o) => { const on = o > 0.5; it.mask.visible = it.walls.visible = it.bedMesh.visible = on; };
  // The cut piece knocks loose, tips forward and tumbles out of frame, still glowing at the edges.
  function setFall(it, u) {
    const i = it.letter.index;
    it.pieceHolder.visible = u > 0 && u < 1;
    setOpen(it, u > 0.02 ? 1 : 0);
    if (u <= 0) return;
    const knock = Math.sin(clamp01(u / 0.16) * Math.PI) * 0.1;
    const g = clamp01((u - 0.1) / 0.9);
    it.pieceHolder.position.set(it.spin * 0.6 * g, -7 * g * g, knock + 2.4 * g);
    it.pieceHolder.rotation.set(g * g * 2.4, it.spin * g * 1.2, it.spin * g * 0.8);
    pieceMats[i].uniforms.uHot.value = 1 - g;
  }
  const setHot = (it, k) => { it.hot.material.opacity = k; };

  layout();
  return {
    key: 'laser', name: 'Laser cut', tone: 'dark', bg: 6, root, items, morph: MORPH,
    materials: [parts.material, sheetMat, wallMat, bedMat, shaveMat, ...pieceMats, ...lineMats],
    // One head per word: its letters are cut one after another, in a shuffled order, once the sheet has landed.
    delays(count, words, rand = Math.random) {
      const out = new Array(count).fill(0);
      firsts = new Set();
      [0, 1, 2].forEach((w) => {
        const idx = [];
        for (let i = 0; i < count; i++) if (words[i] === w) idx.push(i);
        for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
        const start = 0.2 + (w === 1 ? 0.05 : w === 0 ? 0 : 0.025);
        const span = 1 - MORPH - start - 0.02;
        idx.forEach((i, k) => { out[i] = start + (k / Math.max(1, idx.length - 1)) * span; });
        firsts.add(idx[0]);
      });
      return out;
    },
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); layout(); },
    // The storm (and the rain on the lens) clears as soon as the sheet has slammed up in front of it.
    bgT(t, from) { return from === 'chrome' ? Math.min(1, Math.max(0, (t - 0.08) / 0.16)) : null; },
    reset() {
      root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); hinge.rotation.x = 0;
      sheetU.uAlpha.value = 1; sheetU.uDim.value = 0; sheetU.uSpill.value = 0; sheetMat.transparent = false; hinge.visible = true; props.visible = true;
      hemi.intensity = 1.4; key.intensity = 2.2;
      Object.values(tools).forEach((tl) => { tl.shadow.material.uniforms.uOpacity.value = 0.55; tl.obj.traverse((o) => { if (o.isMesh) { o.material.envMapIntensity = 0.9; o.material.opacity = 1; o.material.transparent = false; } }); });
      shaveMat.uniforms.uAlpha.value = 1; shaveMat.transparent = false;
      tally.material.opacity = 0.75;
      items.forEach((it) => { it.isCut = true; setCut(it, 1); setFall(it, 1); setHot(it, 0); it.cooling = false; it.burnt.material.opacity = 0.9; it.hot.material.color.setHex(0xff5a2c); });
      warm.fill(0); bolted.clear(); cutting.clear();
    },
    scene(role, t) {
      if (role === 'in') {
        // The sheet slams up out of the storm on its hinge, bounces once, and settles.
        const u = clamp01(t / 0.2);
        const land = clamp01((t - 0.2) / 0.14);
        const bounce = land > 0 && land < 1 ? Math.sin(land * Math.PI * 2) * Math.exp(-land * 4) * 0.06 : 0;
        hinge.rotation.x = -(Math.PI / 2) * (1 - u * u) - bounce;
        root.position.y = land > 0 && land < 1 ? Math.sin(land * 60) * 0.03 * (1 - land) : 0;
        ctx.camFx.shake = land > 0 && land < 1 ? (1 - land) * 0.8 : 0;
      } else {
        // The workshop lights go down; the board stays where it is while the hologram prints up out of its
        // cuts, then the board dissolves into the dark of the hologram table.
        const dim = ease(clamp01((t - 0.04) / 0.3));
        sheetU.uDim.value = dim;
        sheetU.uSpill.value = ease(clamp01((t - 0.14) / 0.3));
        hemi.intensity = 1.4 * (1 - dim * 0.55); key.intensity = 2.2 * (1 - dim * 0.6);
        Object.values(tools).forEach((tl) => tl.obj.traverse((o) => { if (o.isMesh) o.material.envMapIntensity = 0.9 * (1 - dim * 0.55); }));
        const a = 1 - ease(clamp01((t - 0.42) / 0.24));
        sheetU.uAlpha.value = a;
        sheetMat.transparent = a < 1;
        // The tools and shavings fade with the board.
        props.visible = a > 0.01;
        // The tools go a little ahead of the board, so nothing sits on the wood as the table appears.
        const ap = 1 - ease(clamp01((t - 0.34) / 0.18));
        Object.values(tools).forEach((tl) => tl.obj.traverse((o) => { if (o.isMesh) { o.material.transparent = ap < 1; o.material.opacity = ap; } }));
        Object.values(tools).forEach((tl) => { tl.shadow.material.uniforms.uOpacity.value = 0.55 * ap; });
        shaveMat.uniforms.uAlpha.value = ap; shaveMat.transparent = ap < 1;
        tally.material.opacity = 0.75 * ap;
        items.forEach((it) => { if (a < 0.75) { it.walls.visible = it.bedMesh.visible = it.mask.visible = false; } });
        hinge.visible = a > 0.01;
      }
    },
    tick(t, now, dt) {
      // The tally catches up with the letters cut, a stroke at a time, the pencil's tip on each stroke.
      const ts = tallyState;
      ts.target = items.filter((it) => it.isCut).length;
      if (ts.shown > ts.target) ts.shown = ts.target;
      ts.shown = Math.min(ts.target, ts.shown + dt * 7);
      const n = Math.floor(ts.shown), f = ts.shown - n;
      const dash = n >= tallyEnds.length ? (tallyEnds[tallyEnds.length - 1] || 0) * 1.01 : (tallyStarts[n] ?? 0) + ((tallyEnds[n] ?? 0) - (tallyStarts[n] ?? 0)) * f;
      tally.material.dashSize = dash;
      if (ts.shown < ts.target && tallyPts[n]) {
        const [a, b] = tallyPts[n];
        placePencil(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 2.4, 0.02);
      } else placePencil(pencilRest.x, pencilRest.y, 2.75 + Math.sin(t * 0.7) * 0.02, 0);
      // Every few seconds the plane takes a stroke along the strip and a fresh shaving curls up behind it.
      if (tools.plane) {
        const cyc = (t % 5.5) / 1.4;
        const push = cyc < 1 ? Math.sin(cyc * Math.PI) : 0;
        tools.plane.holder.position.x = plane0.x + push * pencilLen * 0.45;
        const sh = shavings[0];
        if (sh) { const g = cyc < 1 ? cyc : 1; sh.position.x = plane0.x - pencilLen * 0.2 + push * pencilLen * 0.3; sh.scale.setScalar((sh.userData.size || 1) * (0.3 + 0.7 * g)); }
      }
      cutting.forEach((it) => {
        tmp.copy(it.head.position);
        it.holder.localToWorld(tmp);
        cuts.worldToLocal(tmp);
        emit(tmp, 2, 0);
        if (Math.random() < 0.45) emit(tmp, 1, 1);
      });
      for (let j = 0; j < PARTS; j++) {
        if (sLife[j] <= 0) continue;
        if (sKind[j] < 0.5) sVel[j * 3 + 1] -= 9 * dt;
        sPos[j * 3] += sVel[j * 3] * dt; sPos[j * 3 + 1] += sVel[j * 3 + 1] * dt; sPos[j * 3 + 2] += sVel[j * 3 + 2] * dt;
        sLife[j] -= dt * (sKind[j] > 0.5 ? 0.55 : 1.8);
      }
      sGeo.attributes.position.needsUpdate = true;
      sGeo.attributes.aLife.needsUpdate = true;
      sGeo.attributes.aKind.needsUpdate = true;
      // Hot lines cool to char after each cut.
      items.forEach((it) => { if (it.cooling) { setHot(it, Math.max(0, it.hot.material.opacity - dt * 1.2)); if (it.hot.material.opacity <= 0) it.cooling = false; } });
    },
    // 2D hover: the bed under the hole glows warmer near the pointer, and the swell passes through as light.
    hover(it, near, dx, dy, mo) { warm[it.letter.index] = Math.max(near, 0.25 * Math.max(0, mo.lift)); },
    morphIn(i, m, now) {
      const it = items[i];
      const k = clamp01(m / CUT);
      setCut(it, k, now);
      if (k > 0 && k < 1) { setHot(it, 1); it.cooling = false; } else if (k >= 1 && !it.cooling && it.hot.material.opacity > 0.99) it.cooling = true;
      if (k <= 0) setHot(it, 0);
      setFall(it, clamp01((m - CUT) / (1 - CUT)));
      it.isCut = k >= 1;
      it.pieceHolder.visible = m < 1 && (m <= CUT ? m > 0.01 : true);
      if (m <= CUT) { it.pieceHolder.position.set(0, 0, 0); it.pieceHolder.rotation.set(0, 0, 0); pieceMats[i].uniforms.uHot.value = 1; setOpen(it, 0); }
    },
    // Leaving: the holes stay open while the board tips back (see scene); the kerfs glow once more as the
    // hologram prints up out of them.
    morphOut(i, m) {
      const it = items[i];
      setCut(it, 1);
      it.pieceHolder.visible = false;
      if (sheetU.uAlpha.value >= 0.75) setOpen(it, 1);
      setHot(it, Math.sin(clamp01(m / 0.7) * Math.PI) * 0.9);
      const c = clamp01((m - 0.15) / 0.4);
      it.hot.material.color.setRGB(1 - 0.6 * c, 0.35 + 0.5 * c, 0.17 + 0.83 * c);
    },
  };
}
