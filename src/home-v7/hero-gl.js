// The home hero: "Interactive experiences at scale", morphing in place through five made-by-hand styles.
// Every style uses the same letters in the same places, and each change moves letter by letter in a scattered
// order, so the words stay put while their material changes: glass is electroplated into chrome by lightning,
// chrome's last bolt becomes the laser cutting the letters out of a plywood board, the workshop lights go down
// and the letters print up out of the cuts as a hologram over a miniature world, the hologram drops to
// wireframe and dives into a blueprint drawing, and glass fills the drawing to begin again. Loaded after
// first paint; the plain <h1> stays in the page.
import {
  Scene, PerspectiveCamera, WebGLRenderer, Mesh, Object3D, PlaneGeometry, ShaderMaterial, InstancedMesh, Matrix4,
  Quaternion, Vector2, Vector3, Euler, Color, LinearSRGBColorSpace, NoToneMapping, WebGLRenderTarget, Float32BufferAttribute,
} from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BG_VERT, bgFrag, LETTER_VERT, letterFrag, RAIN_FRAG } from './shaders.js';
import { loadFont, placeLetters, letterDelays, TARGET_WIDTH, MAX_LETTERS } from './text.js';
import { createGlass } from './styles/glass.js';
import { createChrome } from './styles/chrome.js';
import { createLaser } from './styles/laser.js';
import { createHolo } from './styles/holo.js';
import { createPrint } from './styles/print.js';

const HOLD = 1800;
const TRANS = 4800;
const INTRO = 2600;
const MORPH = 0.42; // how much of a change one letter's own morph takes
// The loop opens on the blueprint, the easiest to read, and draws it in with the pen.
const NAMES = ['Blueprint', 'Glass', 'Chrome', 'Laser cut', 'Hologram'];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOutBack = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export async function startHero({ root, canvas, pin, reduced, onStyle, onReady }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2);
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const bgScene = new Scene();
  const camera = new PerspectiveCamera(26, 1, 0.5, 2000);
  // The world behind the letters has its own camera, so set pieces can dolly, tilt and shake the world
  // while the words stay exactly where they are. Both render targets are multisampled, so edges stay clean.
  const worldCam = new PerspectiveCamera(26, 1, 0.5, 2000);
  const samples = coarse ? 2 : 4;
  const bgTarget = new WebGLRenderTarget(4, 4, { samples });
  const shared = { uTime: { value: 0 }, uRes: { value: new Vector2(1, 1) }, uDpr: { value: dpr }, uIn: { value: 1 }, uMaskMode: { value: 0 }, uMaskT: { value: 0 }, uEdge: { value: new Color() } };
  const lineRes = new Vector2(1, 1);
  const camFx = { dolly: 0, pitch: 0, roll: 0, lift: 0, shake: 0, zoom: 0, dz: 0 };
  const view = { dist: 10, tanV: 0.23, aspect: 1, gy: 0 };
  const ctx = {
    shared, coarse, lineRes, bgScene, worldCam, camFx, view, renderer,
    bgTexture: { value: bgTarget.texture },
    flash: { value: 0 },
    flashColor: { value: new Vector3(0.6, 0.75, 1.0) },
    decor: { value: null },
    plate: { uPlateR: { value: new Array(MAX_LETTERS).fill(0) }, uStrike: { value: Array.from({ length: MAX_LETTERS }, () => new Vector3()) } },
  };

  // Backgrounds are drawn into a texture first (with any floating objects), so glass can refract what is really behind it.
  const bgShared = { uBgMode: { value: 0 }, uBgT: { value: 0 }, uBgEdge: { value: new Color(1, 1, 1) } };
  const bgMats = {};
  const bgMat = (index, slot) => {
    const key = `${index}:${slot}`;
    if (!bgMats[key]) {
      bgMats[key] = new ShaderMaterial({
        vertexShader: BG_VERT, fragmentShader: bgFrag(index),
        uniforms: { uTime: shared.uTime, uRes: shared.uRes, uDpr: shared.uDpr, uFlash: ctx.flash, uFlashColor: ctx.flashColor, uDecor: ctx.decor, ...bgShared, uIn: { value: 1 }, uSlot: { value: slot } },
        depthTest: false, depthWrite: false, transparent: slot === 1,
      });
    }
    return bgMats[key];
  };
  const quad = new PlaneGeometry(2, 2);
  const bgA = new Mesh(quad, bgMat(0, 0));
  const bgB = new Mesh(quad, bgMat(0, 1));
  [bgA, bgB].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = i - 10; bgScene.add(m); });
  bgB.visible = false;
  // Raindrops on the lens (chrome scene): the finished frame is drawn through a layer of water.
  const sceneTarget = new WebGLRenderTarget(4, 4, { samples, stencilBuffer: true });
  ctx.rain = { value: 0 };
  const postScene = new Scene();
  const post = new Mesh(quad, new ShaderMaterial({ vertexShader: BG_VERT, fragmentShader: RAIN_FRAG, uniforms: { uScene: { value: sceneTarget.texture }, uRes: shared.uRes, uTime: shared.uTime, uRain: ctx.rain, uDpr: shared.uDpr }, depthTest: false, depthWrite: false }));
  post.frustumCulled = false;
  postScene.add(post);
  const copy = new Mesh(quad, new ShaderMaterial({
    vertexShader: BG_VERT,
    fragmentShader: 'uniform sampler2D uTex; uniform vec2 uRes; void main() { gl_FragColor = texture2D(uTex, gl_FragCoord.xy / uRes); }',
    uniforms: { uTex: ctx.bgTexture, uRes: shared.uRes }, depthTest: false, depthWrite: false,
  }));
  copy.frustumCulled = false;
  copy.renderOrder = -10;
  scene.add(copy);

  const group = new Object3D();
  scene.add(group);
  // The blueprint is built first so the intro can start; the other styles are built in the background while it plays.
  const FACTORIES = [createPrint, createGlass, createChrome, createLaser, createHolo];
  const styles = new Array(FACTORIES.length);
  const live = () => styles.filter(Boolean);
  const buildMs = [];
  let tb = performance.now();
  styles[0] = await FACTORIES[0](ctx);
  buildMs.push(Math.round(performance.now() - tb));
  group.add(styles[0].root);
  styles[0].reset();
  styles[0].setBackdrop?.(1);
  const words = styles[0].items.map((it) => it.letter.word);
  const N = words.length;

  // Fit the headline to the screen, leaving room for the bar at the bottom.
  let width = 1, height = 1, baseDist = 10, pull = 0, cols = 5, rows = 7, scrollP = 0;
  const cell = { w: 1, h: 1 };
  const span = { w: TARGET_WIDTH + 0.9, h: 3.95 };
  function resize() {
    width = root.clientWidth; height = root.clientHeight;
    renderer.setSize(width, height, false);
    const buf = renderer.getDrawingBufferSize(new Vector2());
    shared.uRes.value.copy(buf);
    shared.uDpr.value = renderer.getPixelRatio();
    bgTarget.setSize(buf.x, buf.y);
    sceneTarget.setSize(buf.x, buf.y);
    lineRes.set(width, height);
    live().forEach((s) => s.resize?.());
    camera.aspect = width / height;
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const narrow = width < 720;
    const marginW = narrow ? 1.04 : 1.3;
    baseDist = Math.max((span.w * marginW) / 2 / (tanV * camera.aspect), (span.h * 1.5) / 2 / tanV);
    group.position.y = baseDist * tanV * (narrow ? 0.1 : 0.06);
    Object.assign(view, { dist: baseDist, tanV, aspect: camera.aspect, gy: group.position.y, narrow });
    const cellW = span.w * 1.08, cellH = 3.9;
    cols = narrow ? 3 : 5;
    pull = (cols * cellW) / (span.w * marginW) - 1;
    rows = Math.min(13, Math.ceil((2 * baseDist * (1 + pull) * tanV) / cellH) | 1);
    cell.w = cellW; cell.h = cellH;
    placeCells();
    applyCamera();
  }
  function applyCamera() {
    const e = scrollP * scrollP * (3 - 2 * scrollP);
    camera.position.set(0, -group.position.y * e, baseDist * (1 + pull * e));
    camera.updateProjectionMatrix();
    updateWorldCam();
  }
  // The world camera: the letter camera plus whatever the current set piece asks for. A dolly keeps the
  // headline plane the same size while the space behind it stretches (the vertigo shot).
  const look = new Vector3();
  function updateWorldCam(now = performance.now()) {
    const d = camera.position.z, k = 1 + camFx.dolly;
    worldCam.aspect = camera.aspect;
    worldCam.fov = (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) / k / (1 + camFx.zoom)) * 180) / Math.PI;
    const sh = camFx.shake * 0.12;
    const jx = sh * Math.sin(now * 0.071) * Math.sin(now * 0.033), jy = sh * Math.sin(now * 0.057 + 1.3);
    look.set(camera.position.x, camera.position.y + camFx.lift, camFx.dz);
    worldCam.position.set(look.x + jx, look.y + Math.sin(camFx.pitch) * d * k + jy, look.z + Math.cos(camFx.pitch) * d * k);
    worldCam.up.set(Math.sin(camFx.roll), Math.cos(camFx.roll), 0);
    worldCam.lookAt(look.x + jx * 0.5, look.y + jy * 0.5, look.z);
    worldCam.updateProjectionMatrix();
  }

  // "At scale": on scroll the camera pulls back and the headline repeats in a wall of styles.
  // (To be polished: for now the wall uses simple stand-in versions of each style.)
  const mosaicOn = !reduced && !!pin;
  const MOSAIC_STYLES = [0, 2, 3, 4, 5];
  const glassFonts = await Promise.all([loadFont('sans'), loadFont('serif')]);
  const lowGeo = (() => {
    const { letters } = placeLetters([glassFonts[0], glassFonts[1], glassFonts[0]], [1, 1.2, 1]);
    return mergeGeometries(letters.map((l) => {
      const g = new TextGeometry(l.ch, { font: l.font, size: l.size, depth: 0.26 * l.size, curveSegments: 3, bevelEnabled: true, bevelThickness: 0.05 * l.size, bevelSize: 0.03 * l.size, bevelSegments: 1 });
      g.computeBoundingBox();
      const c = new Vector3(); g.boundingBox.getCenter(c);
      g.translate(-c.x, -c.y, -c.z);
      g.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(l.index), 1));
      g.translate(l.x + c.x, l.y + c.y, 0);
      return g;
    }));
  })();
  const mosaic = MOSAIC_STYLES.map((s) => {
    const m = new InstancedMesh(lowGeo, new ShaderMaterial({ vertexShader: LETTER_VERT, fragmentShader: letterFrag(s), uniforms: { ...shared, uSlot: { value: 0 } } }), 13 * 7);
    m.count = 0; m.frustumCulled = false; m.visible = false;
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
      cells.push({ x: dc * cell.w, y: -dr * cell.h, style: ((c * 2 + r) % 5 + 5) % 5, d: Math.hypot(dc, dr * 1.4), seed: Math.sin(c * 12.9 + r * 78.2) });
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
      e3.set(0, (1 - u) * 1.6 * Math.sign(k.seed || 1), 0);
      q4.setFromEuler(e3);
      p3.set(k.x, k.y + Math.sin(time * 1.1 + k.seed * 6) * 0.06, (1 - u) * -2);
      s3.setScalar(Math.max(0.0001, easeOutBack(u)));
      m4.compose(p3, q4, s3);
      mosaic[k.style].setMatrixAt(k.slot, m4);
    });
    mosaic.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  }
  if (mosaicOn) {
    pin.classList.add('is-pinned');
    window.addEventListener('scroll', () => {
      const r = pin.getBoundingClientRect();
      scrollP = clamp01(-r.top / Math.max(1, r.height - window.innerHeight));
      root.style.setProperty('--scroll-p', scrollP.toFixed(3));
      applyCamera();
      requestRender();
    }, { passive: true });
  }
  resize();
  new ResizeObserver(() => { resize(); requestRender(); }).observe(root);

  // The timeline: each change gives every letter its own start time, so the morph moves around the line.
  let cur = 0;
  let trans = null;
  let phaseStart = performance.now();
  let paused = false;
  let frozen = false;
  let warmed = false;
  let pending = null;

  function setBg(from, to) {
    bgA.material = bgMat(styles[from].bg, 0);
    if (to === null) { bgB.visible = false; bgShared.uBgMode.value = 0; return; }
    bgB.material = bgMat(styles[to].bg, 1);
    bgB.material.uniforms.uIn.value = styles[to].bgDraw ? 0 : 1;
    bgShared.uBgMode.value = 5;
    bgShared.uBgT.value = 0;
    bgB.visible = true;
  }
  function finishUi() {
    root.dataset.tone = styles[cur].tone;
    onStyle?.(cur);
  }
  function go(to, now = performance.now()) {
    if (trans || !styles[to]) { pending = to; return; }
    if (to === cur) return;
    const A = styles[cur], B = styles[to];
    if (reduced) {
      B.reset(); A.root.visible = false; B.root.visible = true; A.setBackdrop?.(0); B.setBackdrop?.(1);
      cur = to; setBg(to, null); finishUi(); requestRender();
      return;
    }
    trans = { from: cur, to, t0: now, delays: (B.delays || letterDelays)(N, words), morph: B.morph || MORPH };
    for (let i = 0; i < N; i++) B.morphIn(i, 0, now);
    B.root.visible = true;
    B.setActive?.(true);
    setBg(cur, to);
  }
  // Set pieces: each style may move its own world (and the world camera) through a change.
  function stepScenes(t) {
    if (!trans || trans.intro) return;
    styles[trans.from].scene?.('out', t, styles[trans.to].key);
    styles[trans.to].scene?.('in', t, styles[trans.from].key);
  }
  function stepTimeline(now) {
    if (trans?.intro) {
      // Intro: the glass pours into its letters, scattered across the line.
      const t = clamp01((now - trans.t0) / INTRO);
      for (let i = 0; i < N; i++) styles[0].morphIn(i, clamp01((t - trans.delays[i] * 0.9) / 0.5), now);
      if (t >= 1) { styles[0].reset(); trans = null; phaseStart = now; }
      return;
    }
    if (!trans) {
      if (warmed && !paused && !reduced && now - phaseStart > (styles[cur].hold || HOLD)) go((cur + 1) % styles.length, now);
      return;
    }
    const A = styles[trans.from], B = styles[trans.to];
    const t = clamp01((now - trans.t0) / TRANS);
    trans.t = t;
    for (let i = 0; i < N; i++) {
      const m = clamp01((t - trans.delays[i]) / trans.morph);
      A.morphOut(i, m, now);
      B.morphIn(i, m, now);
    }
    const bt = B.bgT?.(t, A.key) ?? clamp01((t - 0.15) / 0.6);
    bgShared.uBgT.value = bt;
    A.setBackdrop?.(1 - bt);
    B.setBackdrop?.(bt);
    stepScenes(t);
    if (B.bgDraw) bgB.material.uniforms.uIn.value = clamp01((t - 0.1) / 0.6);
    if (t > 0.5 && root.dataset.tone !== B.tone) root.dataset.tone = B.tone;
    if (t >= 1 && !frozen) {
      A.root.visible = false;
      A.setActive?.(false);
      A.reset();
      B.reset();
      cur = trans.to;
      trans = null;
      setBg(cur, null);
      phaseStart = now;
      finishUi();
      if (pending !== null) { const p = pending; pending = null; if (p !== cur) go(p, now); }
    }
  }

  // Pointer: the line tilts towards the mouse, and letters near it lean and lift towards you.
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  root.addEventListener('pointermove', (e) => {
    const r = root.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
    if (paused) requestRender();
  });
  root.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });
  const tilt = { x: 0, y: 0 };
  const v3 = new Vector3();
  const motion = { lift: 0, twist: 0 };
  const easeOut3 = (t) => 1 - Math.pow(1 - t, 3);
  // Letters are never poked one at a time. Two coherent motions only: a slow swell that travels along each
  // line (every letter rises a touch with its neighbours), and, inside a change, one word twisting into place
  // as a ribbon while its new material forms.
  function stepPointer(now, dt) {
    const k = 1 - Math.pow(0.0015, dt);
    pointer.x += (pointer.tx - pointer.x) * k;
    pointer.y += (pointer.ty - pointer.y) * k;
    tilt.y += (pointer.x * 0.16 - tilt.y) * k;
    tilt.x += (-pointer.y * 0.1 - tilt.x) * k;
    group.rotation.set(tilt.x, tilt.y, 0);
    group.updateMatrixWorld();
    const time = now / 1000;
    const calm = reduced || paused ? 0 : 1;
    const tw = trans && !trans.intro ? trans : null;
    const twistWord = tw ? styles[tw.to].twistWord : undefined;
    live().forEach((s) => {
      if (!s.root.visible) return;
      s.items.forEach((it, i) => {
        v3.set(...it.pivot).applyMatrix4(group.matrixWorld).project(camera);
        const dx = v3.x - pointer.x, dy = (v3.y - pointer.y) / Math.max(camera.aspect, 0.6);
        const near = Math.exp(-(dx * dx + dy * dy) * 14);
        motion.lift = calm * Math.sin(time * 1.25 - it.pivot[0] * 0.5 - it.letter.word * 1.2);
        motion.twist = 0;
        if (twistWord !== undefined && twistWord !== null && it.letter.word === twistWord) {
          const m = clamp01(((tw.t || 0) - tw.delays[i]) / tw.morph);
          motion.twist = (1 - easeOut3(m)) * Math.PI * 2 * (twistWord === 0 ? -1 : 1);
        }
        if (s.hover) { s.hover(it, near, dx, dy, motion); return; }
        // 3D styles: lean and lift towards the pointer, ride the swell, twist with their word.
        it.holder.position.y = it.pivot[1];
        it.holder.position.z = it.pivot[2] + near * 0.3 + motion.lift * 0.07;
        it.holder.rotation.x = -dy * near * 0.45 + motion.lift * 0.06 + motion.twist;
        it.holder.rotation.y = dx * near * 0.5;
        it.holder.rotation.z = 0;
      });
    });
  }

  // Render loop: runs only while the hero is on screen, the tab is visible and motion is on.
  let raf = 0;
  let frameOnce = false;
  let last = performance.now();
  let visible = true;
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    shared.uTime.value = now / 1000;
    camFx.dolly = camFx.pitch = camFx.roll = camFx.lift = camFx.shake = camFx.zoom = camFx.dz = 0;
    if (!frozen && (!paused || trans)) stepTimeline(now);
    else if (frozen && trans) stepScenes(trans.t ?? 0);
    live().forEach((s) => { if (s.root.visible || s.key === 'chrome') s.tick?.(now / 1000, now, dt); });
    stepPointer(now, dt);
    stepMosaic(now / 1000);
    updateWorldCam(now);
    renderer.setRenderTarget(bgTarget);
    renderer.render(bgScene, worldCam);
    if (ctx.rain.value > 0.01) {
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(postScene, camera);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
    if (frameOnce) { frameOnce = false; raf = requestAnimationFrame(frame); return; }
    if (running()) raf = requestAnimationFrame(frame);
  }
  const running = () => !frozen && ((visible && !document.hidden && !paused && !reduced) || trans !== null);
  function requestRender() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (running()) requestRender(); }, { threshold: 0.02 }).observe(root);
  document.addEventListener('visibilitychange', () => { if (running()) requestRender(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); root.classList.add('is-fallback'); root.classList.remove('is-live'); });

  if (!reduced) {
    for (let i = 0; i < N; i++) styles[0].morphIn(i, 0);
    trans = { intro: true, t0: performance.now() + 150, delays: letterDelays(N, words) };
  }
  root.dataset.tone = styles[0].tone;
  requestRender();
  requestAnimationFrame(async () => {
    onReady?.();
    for (let i = 1; i < FACTORIES.length; i++) {
      await new Promise((r) => setTimeout(r, 30));
      tb = performance.now();
      const st = await FACTORIES[i](ctx);
      buildMs.push(Math.round(performance.now() - tb));
      st.root.visible = false;
      st.reset();
      st.setBackdrop?.(0);
      st.resize?.();
      group.add(st.root);
      styles[i] = st;
    }
    // Compile every style's shaders in the background so later changes never stall.
    const warm = new Object3D();
    styles.forEach((s) => s.materials.forEach((m) => warm.add(new Mesh(quad, m))));
    styles.forEach((s) => { [0, 1].forEach((slot) => warm.add(new Mesh(quad, bgMat(s.bg, slot)))); });
    warm.add(new Mesh(quad, post.material));
    if (mosaicOn) mosaic.forEach((m) => { const w = new InstancedMesh(lowGeo, m.material, 1); warm.add(w); });
    warm.traverse((o) => { o.frustumCulled = false; });
    await renderer.compileAsync(warm, camera, scene).catch(() => {});
    warmed = true;
    root.dataset.heroReady = String(Math.round(performance.now()));
    if (pending !== null && !trans) { const p = pending; pending = null; go(p); requestRender(); }
  });

  if (new URLSearchParams(location.search).has('hero-debug')) {
    // For checking a change frame by frame: __hero.at(fromIndex, t) freezes the change from that style at t (0 to 1).
    window.__hero = {
      names: NAMES,
      buildMs,
      bgScene,
      at(from, t, seed = 1) {
        frozen = false;
        live().forEach((s) => { s.root.visible = false; s.reset(); s.setBackdrop?.(0); s.setActive?.(false); });
        styles[from].root.visible = true;
        styles[from].setBackdrop?.(1);
        cur = from; trans = null; pending = null;
        setBg(from, null);
        const now = performance.now();
        go((from + 1) % styles.length, now - t * TRANS);
        let s = seed; trans.delays = (styles[(from + 1) % styles.length].delays || letterDelays)(N, words, () => { s = (s * 16807) % 2147483647; return s / 2147483647; });
        frozen = true;
        stepTimeline(now);
        requestRender();
        return `${NAMES[from]} → ${NAMES[(from + 1) % styles.length]} at ${t}`;
      },
      resume() { frozen = false; requestRender(); },
      // Hold on one style with no change running (paused), and pass anything else to its debug hook.
      show(i, ...args) {
        frozen = false; paused = true;
        live().forEach((s) => { s.root.visible = false; s.reset(); s.setBackdrop?.(0); s.setActive?.(false); });
        cur = i; trans = null; pending = null;
        styles[i].root.visible = true; styles[i].setBackdrop?.(1); styles[i].setActive?.(true);
        setBg(i, null); finishUi();
        styles[i].debug?.(...args);
        frameOnce = true; requestRender();
        return NAMES[i];
      },
    };
  }

  return {
    styles: NAMES.map((name) => ({ name })),
    next() { go(((trans && !trans.intro ? trans.to : cur) + 1) % styles.length); requestRender(); },
    go(i) { if (!trans?.intro) go(i); requestRender(); },
    setPaused(p) { paused = p; phaseStart = performance.now(); requestRender(); },
  };
}
