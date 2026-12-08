// The home hero: "Interactive experiences at scale" in 3D letters that cycle through six art styles.
// Loaded lazily after first paint; the plain <h1> stays in the page for screen readers and no-JS.
import {
  InstancedMesh, Matrix4, Quaternion, Vector3, Euler,
  Scene, PerspectiveCamera, WebGLRenderer, Mesh, Object3D, PlaneGeometry, ShaderMaterial,
  Float32BufferAttribute, Vector2, Color, LinearSRGBColorSpace, NoToneMapping,
} from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { toCreasedNormals, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BG_VERT, bgFrag, LETTER_VERT, letterFrag } from './shaders.js';

export const STYLES = [
  { key: 'glass', name: 'Glass', tone: 'dark' },
  { key: 'clay', name: 'Clay', tone: 'dark' },
  { key: 'ink', name: 'Engraving', tone: 'dark' },
  { key: 'chrome', name: 'Chrome', tone: 'light' },
  { key: 'paper', name: 'Paper', tone: 'dark' },
  { key: 'print', name: 'Blueprint', tone: 'light' },
];
// How the hero moves INTO each style. Each change looks different on purpose.
const INTO = ['whip', 'flip', 'wipe', 'dissolve', 'fold', 'iris'];
const MASK = { wipe: 1, dissolve: 2, iris: 3 };
const DURATION = { whip: 520, flip: 1600, wipe: 1400, dissolve: 1600, fold: 1800, iris: 1300 };
const EDGE = { wipe: [0.035, 0.082, 0.251], dissolve: [1.0, 0.78, 0.5], iris: [1, 1, 1] };
const HOLD = 3800;

// On a portrait screen the serif line is set a touch smaller so all three lines share the width.
const lines = (portrait) => [
  { text: 'Interactive', font: 'sans', size: 1 },
  { text: 'experiences', font: 'serif', size: portrait ? 1.06 : 1.2 },
  { text: 'at scale', font: 'sans', size: 1 },
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeIn = (t) => t * t * t;
const easeOutBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export async function startHero({ root, canvas, pin, reduced, onStyle, onReady }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const [sansJson, serifJson] = await Promise.all(['/hero/sans.json', '/hero/serif.json'].map((u) => fetch(u).then((r) => r.json())));
  const fonts = { sans: new Font(sansJson), serif: new Font(serifJson) };
  const kerns = { sans: sansJson.kern || {}, serif: serifJson.kern || {} };

  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  let dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2);
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 0.5, 2000);

  const shared = {
    uTime: { value: 0 },
    uRes: { value: new Vector2(1, 1) },
    uDpr: { value: dpr },
    uMaskMode: { value: 0 },
    uMaskT: { value: 0 },
    uEdge: { value: new Color(0, 0, 0) },
  };

  // Background: two full-screen quads. bgA shows the current style; bgB lays the incoming one over it during a change.
  const bgShared = { uBgMode: { value: 0 }, uBgT: { value: 0 }, uBgEdge: { value: new Color(1, 1, 1) } };
  const bgMats = STYLES.map((_, s) => [0, 1].map((slot) => new ShaderMaterial({
    vertexShader: BG_VERT, fragmentShader: bgFrag(s),
    uniforms: { uTime: shared.uTime, uRes: shared.uRes, uDpr: shared.uDpr, ...bgShared, uSlot: { value: slot } },
    depthTest: false, depthWrite: false, transparent: slot === 1,
  })));
  const quad = new PlaneGeometry(2, 2);
  const bgA = new Mesh(quad, bgMats[0][0]);
  const bgB = new Mesh(quad, bgMats[0][1]);
  [bgA, bgB].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = -2 + i; scene.add(m); });
  bgB.visible = false;
  const bgUniforms = bgShared;

  // One material per style and slot. Slot 0 shows the current style, slot 1 the incoming one during a masked change.
  const mats = STYLES.map((_, s) => [0, 1].map((slot) => new ShaderMaterial({
    vertexShader: LETTER_VERT,
    fragmentShader: letterFrag(s),
    uniforms: { ...shared, uSlot: { value: slot } },
  })));

  // Build the letters: hinge (at the glyph's foot, for folds) > spin (at its centre, for flips) > two meshes.
  const group = new Object3D();
  scene.add(group);
  const letters = [];
  const lowGeos = [];
  let index = 0;
  lines(root.clientHeight > root.clientWidth * 1.1).forEach((line, li) => {
    const font = fonts[line.font];
    const res = font.data.resolution;
    const glyphs = font.data.glyphs;
    const opts = {
      font, size: line.size, depth: 0.26 * line.size, curveSegments: coarse ? 5 : 7,
      bevelEnabled: true, bevelThickness: 0.05 * line.size, bevelSize: 0.03 * line.size, bevelSegments: coarse ? 2 : 4,
    };
    const lowOpts = { ...opts, curveSegments: 3, bevelSegments: 1 };
    const items = [];
    let pen = 0;
    [...line.text].forEach((ch, ci) => {
      if (ch === ' ') { pen += 0.3 * line.size; return; }
      let geo = new TextGeometry(ch, opts);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2;
      geo.translate(-cx, -cy, -cz);
      geo = toCreasedNormals(geo, 0.55);
      const count = geo.attributes.position.count;
      geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(count).fill(index), 1));
      const low = new TextGeometry(ch, lowOpts);
      low.translate(-cx, -cy, -cz);
      low.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(low.attributes.position.count).fill(index), 1));
      items.push({ geo, low, x: pen + cx, foot: bb.min.y, half: cy - bb.min.y, index: index++ });
      pen += (glyphs[ch].ha * line.size) / res;
      const next = line.text[ci + 1];
      if (next && kerns[line.font][ch + next]) pen += (kerns[line.font][ch + next] * line.size) / res;
    });
    const y = [1.16, 0, -1.12][li];
    items.forEach((it) => {
      it.low.translate(it.x - pen / 2, y + it.foot + it.half, 0);
      lowGeos.push(it.low);
      const hinge = new Object3D();
      hinge.position.set(it.x - pen / 2, y + it.foot, 0);
      const spin = new Object3D();
      spin.position.y = it.half;
      const a = new Mesh(it.geo, mats[0][0]);
      const b = new Mesh(it.geo, mats[0][1]);
      b.visible = false;
      spin.add(a, b);
      hinge.add(spin);
      group.add(hinge);
      letters.push({ hinge, spin, a, b, half: it.half, index: it.index, line: li, swapped: false });
    });
  });
  const total = letters.length;

  // Fit the headline to the screen, leaving room for the bar at the bottom.
  let width = 1, height = 1;
  let baseDist = 10, pull = 0, cols = 5, rows = 7, scrollP = 0;
  const cell = { w: 1, h: 1 };
  const span = { w: 0, h: 3.5 };

  // "At scale": as the visitor scrolls, the camera pulls back and the headline repeats in every style.
  const mosaicOn = !reduced && !!pin;
  const lowGeo = mergeGeometries(lowGeos);
  lowGeos.forEach((g) => g.dispose());
  const MAX_CELLS = 13 * 7;
  const mosaicMats = STYLES.map((_, s) => new ShaderMaterial({
    vertexShader: LETTER_VERT, fragmentShader: letterFrag(s),
    uniforms: { ...shared, uMaskMode: { value: 0 }, uMaskT: { value: 0 }, uSlot: { value: 0 } },
  }));
  const mosaic = STYLES.map((_, s) => {
    const m = new InstancedMesh(lowGeo, mosaicMats[s], MAX_CELLS);
    m.count = 0;
    m.frustumCulled = false;
    m.visible = false;
    group.add(m);
    return m;
  });
  let cells = [];
  function placeCells() {
    cells = [];
    const half = { c: (cols - 1) / 2, r: (rows - 1) / 2 };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const dc = c - half.c, dr = r - half.r;
      if (dc === 0 && dr === 0) continue;
      const style = ((c * 2 + r + 5) % 6 + 6) % 6;
      cells.push({ x: dc * cell.w, y: -dr * cell.h, style, d: Math.hypot(dc, dr * 1.4), seed: Math.sin(c * 12.9 + r * 78.2) });
    }
    const maxD = Math.max(...cells.map((k) => k.d), 1);
    cells.forEach((k) => { k.d /= maxD; });
    mosaic.forEach((m) => { m.count = 0; });
    cells.forEach((k) => { k.slot = mosaic[k.style].count++; });
  }
  const m4 = new Matrix4(), q4 = new Quaternion(), p3 = new Vector3(), s3 = new Vector3(), e3 = new Euler();
  function stepMosaic(time) {
    const show = mosaicOn && scrollP > 0.002;
    mosaic.forEach((m) => { m.visible = show; });
    if (!show) return;
    cells.forEach((k) => {
      const u = clamp01((scrollP - k.d * 0.5) / 0.4);
      const sc = Math.max(0.0001, easeOutBack(u));
      e3.set(0, (1 - u) * 1.6 * Math.sign(k.seed || 1), 0);
      q4.setFromEuler(e3);
      p3.set(k.x, k.y + Math.sin(time * 1.1 + k.seed * 6) * 0.06, (1 - u) * -2);
      s3.setScalar(sc);
      m4.compose(p3, q4, s3);
      mosaic[k.style].setMatrixAt(k.slot, m4);
    });
    mosaic.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  }
  if (mosaicOn) {
    pin.classList.add('is-pinned');
    const onScroll = () => {
      const r = pin.getBoundingClientRect();
      const travel = Math.max(1, r.height - window.innerHeight);
      scrollP = clamp01(-r.top / travel);
      root.style.setProperty('--scroll-p', scrollP.toFixed(3));
      applyCamera();
      requestRender();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
  }
  letters.forEach((l) => { span.w = Math.max(span.w, Math.abs(l.hinge.position.x) * 2 + 0.9); });
  function resize() {
    width = root.clientWidth; height = root.clientHeight;
    renderer.setSize(width, height, false);
    const buf = renderer.getDrawingBufferSize(new Vector2());
    shared.uRes.value.copy(buf);
    shared.uDpr.value = renderer.getPixelRatio();
    camera.aspect = width / height;
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const narrow = width < 720;
    const marginW = narrow ? 1.04 : 1.32;
    const dW = (span.w * marginW) / 2 / (tanV * camera.aspect);
    const dH = (span.h * 1.5) / 2 / tanV;
    const dist = Math.max(dW, dH);
    baseDist = dist;
    // Nudge the headline up so the bottom bar never covers it.
    group.position.y = dist * tanV * (narrow ? 0.1 : 0.06);
    // The wall of headlines: enough columns and rows to fill the pulled-back view.
    const cellW = span.w * 1.08, cellH = 3.9;
    cols = narrow ? 3 : 5;
    pull = (cols * cellW) / (span.w * marginW) - 1;
    const viewH = 2 * dist * (1 + pull) * tanV;
    rows = Math.min(13, Math.ceil(viewH / cellH) | 1);
    cell.w = cellW; cell.h = cellH;
    placeCells();
    applyCamera();
  }
  function applyCamera() {
    const e = scrollP * scrollP * (3 - 2 * scrollP);
    camera.position.set(0, -group.position.y * e, baseDist * (1 + pull * e));
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(() => { resize(); if (typeof projectLetters === 'function') projectLetters(); requestRender?.(); }).observe(root);

  // State.
  let cur = 0;
  let trans = null;
  let intro = reduced ? null : { t0: performance.now() };
  let arrive = null;
  let paused = false;
  let warmed = false;
  let lastChange = performance.now();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, active: false };
  const tilt = { x: 0, y: 0 };

  function setMaterial(l, style) { l.a.material = mats[style][0]; l.b.material = mats[style][1]; }

  let pending = null;
  function go(to) {
    if (trans) { pending = to; return true; }
    if (to === cur) return false;
    const mode = reduced ? 'cut' : INTO[to];
    const now = performance.now();
    if (mode === 'cut') { finish(to); return true; }
    trans = { from: cur, to, mode, t0: now, dur: DURATION[mode] };
    bgA.material = bgMats[cur][0];
    bgB.material = bgMats[to][1];
    bgUniforms.uBgT.value = 0;
    letters.forEach((l) => { l.swapped = false; });
    if (MASK[mode]) {
      shared.uMaskMode.value = MASK[mode];
      shared.uMaskT.value = 0;
      shared.uEdge.value.setRGB(...EDGE[mode]);
      bgUniforms.uBgMode.value = MASK[mode];
      bgUniforms.uBgEdge.value.setRGB(...EDGE[mode]);
      bgB.visible = true;
      letters.forEach((l) => { l.b.material = mats[to][1]; l.b.visible = true; });
    } else if (mode === 'whip') {
      canvas.animate(
        [{ filter: 'blur(0px)', transform: 'none' }, { filter: 'blur(16px)', transform: 'translateX(-3%) scaleX(1.08)' }, { filter: 'blur(0px)', transform: 'none' }],
        { duration: DURATION.whip, easing: 'cubic-bezier(.7,0,.3,1)' },
      );
    } else {
      bgUniforms.uBgMode.value = 4;
      bgB.visible = true;
    }
    return true;
  }

  function finish(to) {
    letters.forEach((l) => { setMaterial(l, to); l.b.visible = false; l.hinge.rotation.x = 0; l.spin.rotation.set(0, 0, 0); l.spin.position.z = 0; });
    shared.uMaskMode.value = 0;
    bgA.material = bgMats[to][0]; bgB.visible = false; bgUniforms.uBgMode.value = 0;
    cur = to;
    trans = null;
    lastChange = performance.now();
    if (!reduced && STYLES[to].key === 'clay') arrive = { t0: lastChange };
    root.dataset.tone = STYLES[to].tone;
    onStyle?.(to);
    if (paused || reduced) requestRender();
    if (pending !== null) { const p = pending; pending = null; if (p !== cur) go(p); }
  }

  function stepTransition(now) {
    const t = clamp01((now - trans.t0) / trans.dur);
    const { mode, to } = trans;
    if (t > 0.5) root.dataset.tone = STYLES[to].tone;
    if (MASK[mode]) {
      shared.uMaskT.value = easeInOut(t);
      bgUniforms.uBgT.value = easeInOut(t);
    } else if (mode === 'whip') {
      if (t >= 0.5 && !letters[0].swapped) {
        letters.forEach((l) => { setMaterial(l, to); l.swapped = true; });
        bgA.material = bgMats[to][0];
      }
    } else {
      bgUniforms.uBgT.value = easeInOut(t);
      letters.forEach((l, i) => {
        const s = i / (total - 1);
        if (mode === 'flip') {
          const u = clamp01((t - s * 0.42) / 0.58);
          const e = easeInOut(u);
          l.spin.rotation.y = e * Math.PI * 2;
          l.spin.position.z = Math.sin(u * Math.PI) * 0.35;
          if (e >= 0.25 && !l.swapped) { setMaterial(l, to); l.swapped = true; }
        } else {
          const u = clamp01((t - s * 0.4) / 0.6);
          if (u < 0.45) {
            l.hinge.rotation.x = -easeIn(u / 0.45) * Math.PI / 2;
          } else {
            if (!l.swapped) { setMaterial(l, to); l.swapped = true; }
            l.hinge.rotation.x = -(1 - easeOutBack((u - 0.45) / 0.55)) * Math.PI / 2;
          }
        }
      });
    }
    if (t >= 1) finish(to);
  }

  // Pointer: the line tilts towards the cursor or thumb; letters near it lift towards you.
  const ndc = new Vector2();
  function onMove(e) {
    const r = root.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
    pointer.active = true;
    if (paused) requestRender();
  }
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; pointer.active = false; });
  root.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') { pointer.tx = 0; pointer.ty = 0; pointer.active = false; } });

  const projected = letters.map(() => new Vector2());
  function projectLetters() {
    letters.forEach((l, i) => {
      const v = l.hinge.position.clone();
      v.y += l.half + group.position.y;
      v.project(camera);
      projected[i].set(v.x, v.y);
    });
  }
  projectLetters();

  function stepLetters(now, dt) {
    const k = 1 - Math.pow(0.0015, dt);
    pointer.x += (pointer.tx - pointer.x) * k;
    pointer.y += (pointer.ty - pointer.y) * k;
    tilt.y += (pointer.x * 0.2 - tilt.y) * k;
    tilt.x += (-pointer.y * 0.14 - tilt.x) * k;
    group.rotation.set(tilt.x, tilt.y + (reduced || paused ? 0 : Math.sin(now * 0.00025) * 0.05), 0);
    const time = now / 1000;
    letters.forEach((l, i) => {
      const dx = projected[i].x - pointer.x;
      const dy = (projected[i].y - pointer.y) / Math.max(camera.aspect, 0.6);
      const near = pointer.active ? Math.exp(-(dx * dx + dy * dy) * 14) : 0;
      const float = reduced || paused ? 0 : Math.sin(time * 1.3 + i * 0.5) * 0.03;
      l.spin.position.y = l.half + float;
      if (!trans || MASK[trans.mode] || trans.mode === 'whip') {
        l.spin.position.z = near * 0.35;
        l.spin.rotation.x = -dy * near * 0.5;
        l.spin.rotation.y = dx * near * 0.6;
      }
      // Intro: the letters stand up from flat, one after another.
      if (intro) {
        const u = clamp01(((now - intro.t0) - i * 38) / 1100);
        l.hinge.rotation.x = -(1 - easeOutBack(u)) * Math.PI / 2;
        l.spin.scale.setScalar(0.4 + 0.6 * Math.min(1, u * 1.6));
      }
      // Clay lands with a squash and a bounce.
      if (arrive) {
        const u = (now - arrive.t0 - i * 30) / 900;
        const amp = u > 0 && u < 1 ? Math.sin(u * Math.PI * 3) * (1 - u) * 0.22 : 0;
        l.spin.scale.set(1 + amp * 0.6, 1 - amp, 1 + amp * 0.6);
      }
    });
    if (intro && now - intro.t0 > 1100 + total * 38) { intro = null; letters.forEach((l) => l.spin.scale.setScalar(1)); }
    if (arrive && now - arrive.t0 > 900 + total * 30) { arrive = null; letters.forEach((l) => l.spin.scale.setScalar(1)); }
  }

  // Render loop: runs only while the hero is on screen, the tab is visible and motion is on.
  let raf = 0;
  let last = performance.now();
  let visible = true;
  const frameTimes = [];
  let adapted = false;
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    shared.uTime.value = now / 1000;
    if (trans) stepTransition(now);
    else if (warmed && !paused && !reduced && now - lastChange > HOLD) go((cur + 1) % STYLES.length);
    stepLetters(now, dt);
    stepMosaic(now / 1000);
    renderer.render(scene, camera);
    // If the device struggles, drop resolution once.
    if (!adapted && !intro) {
      frameTimes.push(dt);
      if (frameTimes.length === 90) {
        adapted = true;
        frameTimes.sort((a, b) => a - b);
        if (frameTimes[45] > 0.024 && dpr > 1) { dpr = 1; renderer.setPixelRatio(1); resize(); }
      }
    }
    if (running()) raf = requestAnimationFrame(frame);
  }
  const running = () => visible && !document.hidden && !paused && !reduced || (trans !== null) || intro !== null;
  function requestRender() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function wake() { if (running()) requestRender(); }

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }, { threshold: 0.02 }).observe(root);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); root.classList.add('is-fallback'); root.classList.remove('is-live'); });

  root.dataset.tone = STYLES[0].tone;
  requestRender();
  requestAnimationFrame(() => {
    onReady?.();
    projectLetters();
    // Compile the other styles' shaders in the background so later changes never stall.
    const warm = new Object3D();
    mats.flat().forEach((m) => warm.add(new Mesh(letters[0].a.geometry, m)));
    if (mosaicOn) mosaic.forEach((m) => { const w = new InstancedMesh(lowGeo, m.material, 1); w.frustumCulled = false; warm.add(w); });
    bgMats.flat().forEach((m) => { const q = new Mesh(quad, m); q.frustumCulled = false; warm.add(q); });
    renderer.compileAsync(warm, camera, scene).catch(() => {}).finally(() => { warmed = true; });
  });

  return {
    styles: STYLES,
    next() { const ok = go((cur + 1) % STYLES.length); requestRender(); return ok; },
    go(i) { const ok = go(i); requestRender(); return ok; },
    setPaused(p) { paused = p; lastChange = performance.now(); requestRender(); },
  };
}
