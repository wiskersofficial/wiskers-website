// Glass: clear letters that refract the real background, including the glossy shapes floating behind them.
// Arrives by filling each drawn outline from the bottom up. Leaves by being electroplated into chrome
// (the chrome style paints over it from a lightning strike; this style hides where the plating has reached).
import { Mesh, Object3D, ShaderMaterial, Float32BufferAttribute, ExtrudeGeometry, EdgesGeometry, BackSide, PlaneGeometry, DoubleSide } from 'three';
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
  // A smooth "lens" normal (mostly from the position across the letter, a little from the surface), so the
  // bending changes gently across bevels instead of jumping at every crease.
  vec3 P = normalize(N * 0.55 + vec3(vO.xy * 0.95, 0.35));
  float th = 1.0 - ndv;
  float pth = 1.0 - max(dot(P, V), 0.0);
  vec2 off = P.xy * (0.05 + 0.05 * smoothstep(0.0, 1.0, th)) * vec2(uRes.y / uRes.x, 1.0) * 1.6;
  vec3 c = vec3(bgAt(suv - off * 0.85).r, bgAt(suv - off).g, bgAt(suv - off * 1.18).b);
  c = 0.6 * c + 0.4 * vec3(bgAt(suv - off * 0.92 + vec2(0.0015, 0.0)).r, bgAt(suv - off * 1.04 - vec2(0.0, 0.0015)).g, bgAt(suv - off * 1.12 + vec2(0.0, 0.0015)).b);
  c = mix(c, vec3(0.97, 0.99, 1.0), 0.05);
  // A faint ink-blue tint in the body, so clear glass still reads against the pale room.
  c = mix(c, c * vec3(0.58, 0.66, 0.84), 0.46);
  c = mix(c, c * vec3(0.3, 0.4, 0.64), smoothstep(0.2, 0.8, th) * 0.9);
  vec3 R = reflect(-V, P);
  float box = smoothstep(0.32, 0.4, R.y) * (1.0 - smoothstep(0.6, 0.68, R.y)) * smoothstep(-0.75, -0.45, R.x) * (1.0 - smoothstep(0.1, 0.35, R.x));
  float side = smoothstep(0.55, 0.65, R.x) * (1.0 - smoothstep(0.8, 0.9, R.x));
  c += box * 0.75 + side * vec3(1.0, 0.95, 0.92) * 0.35;
  c = mix(c, vec3(1.0), pow(pth, 2.6) * 0.35);
  c += pow(max(dot(reflect(-L, N), V), 0.0), 70.0) * 1.4;
  c *= 1.0 - 0.5 * smoothstep(0.55, 1.0, th);
  // An ink line round each letter's edge, like the drawn objects in the room, so the words read on the pale wall.
  c = mix(c, INK, smoothstep(0.62, 0.86, th) * 0.85);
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
  gl_FragColor = vec4(uColor, uOpacity);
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
const PALETTE = [[0.96, 0.86, 0.56], [0.56, 0.77, 0.86], [0.94, 0.62, 0.62], [0.56, 0.81, 0.72]];
// x, y, z, size: big, and allowed to overlap and drift through each other.
// Mostly around the headline, with one or two far behind it for the glass to bend.
// On a tall phone screen the headline fills the width, so the objects sit above and below it instead.
const SPOTS_NARROW = [[0.0, 0.4, -9, 4.0], [2.6, -3.6, -6, 3.4], [1.8, 6.4, -10, 4.2], [-2.6, -4.2, -5, 3.4], [0.4, 8.4, -9, 3.0], [3.4, 4.2, -9, 3.2], [-2.2, 8.0, -14, 4.6], [0.6, -5.6, -6, 2.8]];
// Pulled in around the middle so the objects crowd the headline and are seen bent through the glass; the light bulb
// sits right in the centre.
const SPOTS = [[0.2, 0.4, -8, 5.0], [5.4, -1.0, -6, 4.4], [3.2, 4.6, -12, 4.6], [-6.2, -2.4, -5, 4.2], [-3.4, 3.8, -9, 3.6], [6.4, 2.6, -9, 4.4], [-9.0, 4.6, -14, 5.6], [1.6, -4.3, -7, 3.4]];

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
      // Outline: a slightly fattened copy, drawn inside out in ink, using smooth normals so corners stay closed.
      const smooth = mergeVertices(geo.clone().deleteAttribute('normal'));
      smooth.computeVertexNormals();
      const hull = new Mesh(smooth, new ShaderMaterial({ vertexShader: HULL_VERT, fragmentShader: HULL_FRAG, side: BackSide, transparent: true, uniforms: { uWidth: { value: 0.014 }, uOpacity: { value: 1 } } }));
      const lm = new LineMaterial({ color: 0x091540, linewidth: 2.2, transparent: true, opacity: 1, dashed: true, dashSize: 1e5, gapSize: 1e5 });
      lm.resolution.copy(ctx.lineRes);
      lineMats.push(lm);
      const edges = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(geo, 48)), lm);
      edges.computeLineDistances();
      const ends = edges.geometry.attributes.instanceDistanceEnd;
      const obj = new Object3D();
      obj.add(hull, fill, edges);
      obj.scale.setScalar(spot[3]);
      obj.position.set(spot[0], spot[1], spot[2]);
      obj.userData = { slot: i % SPOTS.length, base: spot, phase: i * 1.37, spin: (entry.spin ?? 0.25) * 0.7, tilt: entry.tilt ?? 0.3, lm, total: ends.getX(ends.count - 1) };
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

// The room's floor: a real plane, so the camera can move through the room. Through the change from the
// blueprint it stands up as the blueprint sheet itself, then falls back with a thud and becomes the floor.
const FLOOR_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vW;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const FLOOR_FRAG = /* glsl */ `
uniform float uBlue; uniform float uOpacity; uniform vec2 uSize;
varying vec2 vUv; varying vec3 vW;
float gridAA(vec2 p, float w) { vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p); return 1.0 - clamp(min(g.x, g.y) - w, 0.0, 1.0); }
void main() {
  vec2 q = vUv * uSize;
  vec3 floorC = mix(vec3(0.74, 0.85, 0.91), vec3(0.79, 0.88, 0.93), vUv.y);
  vec3 bp = vec3(0.043, 0.20, 0.36);
  bp = mix(bp, vec3(0.55, 0.80, 0.95), 0.13 * gridAA(q / 0.5, 0.0));
  bp = mix(bp, vec3(0.70, 0.88, 1.0), 0.28 * gridAA(q / 2.5, 0.2));
  vec3 c = mix(floorC, bp, uBlue);
  // The ink line where the floor meets the wall.
  float far = (1.0 - vUv.y) * uSize.y;
  float px = far / max(fwidth(far), 1e-5);
  c = mix(c, vec3(0.035, 0.082, 0.251), (1.0 - smoothstep(1.2, 2.4, px)) * (1.0 - uBlue));
  gl_FragColor = vec4(c, uOpacity);
}
`;
const WIN_FRAG = /* glsl */ `
uniform float uOpacity; varying vec2 vUv; varying vec3 vW;
void main() {
  vec3 c = mix(vec3(0.80, 0.90, 0.96), vec3(0.93, 0.96, 0.98), vUv.y);
  gl_FragColor = vec4(c, uOpacity);
}
`;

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
  // The room: floor on a hinge at its near edge, and a window on the far wall.
  const WALL_Z = -18;
  const floorU = { uBlue: { value: 0 }, uOpacity: { value: 1 }, uSize: { value: [1, 1] } };
  const floorMat = new ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, uniforms: floorU, transparent: true, side: DoubleSide, depthWrite: false });
  const hinge = new Object3D();
  const floor = new Mesh(new PlaneGeometry(1, 1), floorMat);
  floor.renderOrder = 1; floor.frustumCulled = false;
  hinge.add(floor);
  backdrop.add(hinge);
  const winMat = new ShaderMaterial({ vertexShader: FLOOR_VERT, fragmentShader: WIN_FRAG, uniforms: { uOpacity: { value: 1 } }, transparent: true, depthWrite: false });
  const win = new Mesh(new PlaneGeometry(1, 1), winMat);
  win.renderOrder = 2; win.frustumCulled = false;
  const winLineMat = new LineMaterial({ color: 0x091540, linewidth: 2.4, transparent: true, opacity: 1, dashed: true, dashSize: 1e5, gapSize: 1e5 });
  lineMats.push(winLineMat);
  const winLines = new LineSegments2(new LineSegmentsGeometry().setPositions([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0,
    0, -0.5, 0, 0, 0.5, 0, -0.5, 0.08, 0, 0.5, 0.08, 0, -0.58, -0.56, 0, 0.58, -0.56, 0,
  ]), winLineMat);
  winLines.computeLineDistances();
  const winTotal = (() => { const e = winLines.geometry.attributes.instanceDistanceEnd; return e.getX(e.count - 1); })();
  winLines.renderOrder = 3; winLines.frustumCulled = false;
  const winBox = new Object3D();
  winBox.add(win, winLines);
  backdrop.add(winBox);
  const room = { floorY: -3, near: 0, len: 10 };
  function layout() {
    const { dist, tanV, aspect } = ctx.view;
    const depth = dist - WALL_Z;
    room.floorY = -0.47 * depth * tanV;
    const D = 0.88 * (-room.floorY / tanV);
    room.near = dist - D;
    room.len = room.near - WALL_Z;
    const W = Math.max(depth * tanV * aspect * 2.6, 30);
    floor.geometry.dispose();
    floor.geometry = new PlaneGeometry(W, room.len).rotateX(-Math.PI / 2).translate(0, 0, -room.len / 2);
    floorU.uSize.value = [W, room.len];
    hinge.position.set(0, room.floorY, room.near);
    const H = depth * tanV;
    const narrow = aspect < 0.9;
    winBox.position.set(narrow ? -0.3 * H * aspect : -0.62 * H * aspect, narrow ? 0.62 * H : 0.42 * H, WALL_Z + 0.01);
    winBox.scale.set(H * (narrow ? 0.36 : 0.3), H * (narrow ? 0.3 : 0.42), 1);
  }
  let objs = [];
  let lastBackdrop = 1, drawK = 1;
  const applyLook = () => {
    const a = lastBackdrop;
    const lineK = Math.min(1, drawK / 0.6), fillK = Math.min(1, Math.max(0, (drawK - 0.45) / 0.45));
    objs.forEach((o) => {
      o.traverse((m) => { if (m.material?.uniforms?.uOpacity) m.material.uniforms.uOpacity.value = a * fillK; });
      o.userData.lm.opacity = a; o.userData.lm.dashSize = lineK >= 1 ? 1e5 : lineK * o.userData.total;
    });
    winMat.uniforms.uOpacity.value = a * fillK;
    winLineMat.opacity = a; winLineMat.dashSize = lineK >= 1 ? 1e5 : lineK * winTotal;
    floorU.uOpacity.value = a;
  };
  loadDrawnObjects(ctx, backdrop, lineMats).then((o) => { objs = o; lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); applyLook(); });
  layout();

  const fill = uniforms.uFill.value;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (t) => t * t * (3 - 2 * t);
  const restFloor = () => { hinge.rotation.x = 0; floor.scale.z = 1; floorU.uBlue.value = 0; };
  return {
    key: 'glass', name: 'Glass', tone: 'dark', bg: 0, root, items, materials: [material, floorMat, winMat], twistWord: 1,
    reset() { fill.fill(1.2); uniforms.uPlated.value = 0; restFloor(); drawK = 1; applyLook(); },
    setBackdrop(a) { lastBackdrop = a; backdrop.visible = a > 0.01; applyLook(); },
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); layout(); },
    // The pink wall shows through as soon as the blueprint sheet starts to fall.
    bgT(t, from) { return from === 'print' ? clamp01((t - 0.04) / 0.12) : null; },
    scene(role, t, other) {
      if (role === 'in' && other === 'print') {
        // The blueprint stands as a sheet facing us, tips back, falls flat with a thud, and bleaches into the floor.
        const fall = clamp01((t - 0.14) / 0.36);
        const g = fall * fall * fall;
        const land = clamp01((t - 0.5) / 0.22);
        const bounce = land > 0 && land < 1 ? Math.sin(land * Math.PI * 2.2) * Math.exp(-land * 4) * 0.09 : 0;
        hinge.rotation.x = (Math.PI / 2) * (1 - g) + bounce;
        // Standing, the sheet must reach past the top of the screen; it shortens to the floor's length as it falls.
        floor.scale.z = 1 + 1.5 * (1 - g);
        floorU.uBlue.value = 1 - ease(clamp01((t - 0.5) / 0.3));
        lastBackdrop = 1; backdrop.visible = true;
        drawK = clamp01((t - 0.55) / 0.4);
        applyLook();
        floorU.uOpacity.value = clamp01(t / 0.06);
        ctx.camFx.shake = land > 0 && land < 1 ? Math.exp(-land * 5) * 1.0 : 0;
        // A slight push in as it lands (only ever towards us, so the floor's near edge never comes into view).
        ctx.camFx.dolly = -0.12 * Math.sin(Math.PI * clamp01((t - 0.14) / 0.75));
      }
      if (role === 'out') {
        // The storm arrives: the room rushes in around the letters (a slow vertigo) as it darkens.
        ctx.camFx.dolly = -0.35 * ease(clamp01((t - 0.05) / 0.8));
        // The floor drops away beneath the letters instead of fading over the storm.
        hinge.rotation.x = -0.9 * Math.pow(clamp01((t - 0.08) / 0.45), 2);
      }
    },
    tick(t) {
      objs.forEach((o) => {
        const { base, phase, spin, tilt } = o.userData;
        const b = ctx.view.aspect < 0.9 ? SPOTS_NARROW[o.userData.slot] : base;
        o.scale.setScalar(b[3]);
        o.position.set(b[0] + Math.sin(t * 0.15 + phase) * 0.9, b[1] + Math.cos(t * 0.12 + phase) * 0.5, b[2] + Math.sin(t * 0.09 + phase) * 1.2);
        o.rotation.set(Math.sin(t * 0.25 + phase) * tilt, t * spin + phase, Math.sin(t * 0.18 + phase) * tilt * 0.5);
      });
    },
    // Fill from the bottom up, like glass poured into a mould.
    morphIn(i, m) { uniforms.uPlated.value = 0; fill[i] = m >= 1 ? 1.2 : -0.05 + m * 1.1; },
    // Leaving into chrome: nothing to do here; the plating hides the glass as it spreads.
    morphOut() { uniforms.uPlated.value = 1; },
  };
}
