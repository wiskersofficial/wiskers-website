// Chrome: liquid chrome on the same solid letters as glass. Arrives by electroplating: a lightning bolt strikes
// each letter in turn and the chrome spreads from the strike point with a crackling blue edge, flashing the storm
// behind. Leaves by glowing red-hot and pressing flat into the laser-cutting sheet.
import { Mesh, Object3D, ShaderMaterial, Vector3 } from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { COMMON } from '../shaders.js';
import { getBase, MAX_LETTERS } from '../text.js';
import { SOLID_VERT, PLATE_GLSL, solidFor } from './glass.js';

const FRAG = COMMON + PLATE_GLSL + /* glsl */ `
uniform float uHeat[${MAX_LETTERS}];
uniform float uGone[${MAX_LETTERS}];
uniform float uFlash;
uniform vec3 uFlashColor;
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
varying float vY;
varying float vL;
void main() {
  int li = int(vL + 0.5);
  float e = plateEdge(vL, vO);
  if (e < 0.0) discard;
  float gone = uGone[li];
  float burn = fbm(vO * 6.0 + 2.0) - mix(-0.1, 1.05, gone);
  if (burn < 0.0) discard;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vV);
  vec3 n = normalize(N + vec3(vO.xy * 1.1, 0.0));
  n.xy += 0.06 * vec2(sin(vO.y * 11.0 + uTime * 2.2), cos(vO.x * 9.0 - uTime * 1.7));
  n = normalize(n);
  vec3 R = reflect(-V, n);
  float y = R.y;
  vec3 sky = mix(vec3(0.30, 0.34, 0.62), vec3(0.88, 0.92, 1.0), smoothstep(0.05, 0.8, y));
  vec3 ground = mix(vec3(0.01, 0.01, 0.03), vec3(0.16, 0.12, 0.3), smoothstep(-0.9, 0.0, y));
  vec3 env = mix(ground, sky, smoothstep(-0.02, 0.02, y));
  env += exp(-abs(y - 0.02) * 30.0) * 1.1;
  env += smoothstep(0.62, 0.7, R.x) * (1.0 - smoothstep(0.86, 0.94, R.x)) * 0.9;
  env += vec3(0.55, 0.75, 1.0) * smoothstep(0.6, 0.7, -R.x) * 0.6;
  vec3 c = env + pow(1.0 - max(dot(n, V), 0.0), 4.0) * vec3(0.4, 0.5, 1.0) * 0.4;
  // The lightning's colour flashes across the chrome.
  c += uFlashColor * uFlash * (0.25 + 0.9 * smoothstep(-0.1, 0.7, R.y));
  // The plating front crackles with electricity.
  float crackle = noise(vec3(vO * 40.0 + uTime * 20.0));
  float band = 1.0 - smoothstep(0.0, 0.06 + crackle * 0.05, e);
  c = mix(c, vec3(0.75, 0.88, 1.0) * 1.6, band * step(e, 9.0));
  // Heat: red-hot from the bottom up before it presses flat.
  float heat = uHeat[li];
  vec3 hot = mix(vec3(0.9, 0.12, 0.05), vec3(1.0, 0.75, 0.3), smoothstep(0.4, 1.0, heat));
  c = mix(c, hot * 1.2, heat * smoothstep(heat * 1.3 - 0.2, heat * 1.3 + 0.1, 1.0 - vY) * 0.9);
  c = mix(c, vec3(1.0, 0.6, 0.2) * 1.5, (1.0 - smoothstep(0.0, 0.07, burn)) * step(0.001, gone));
  gl_FragColor = vec4(c, 1.0);
}
`;

// A jagged bolt from above the frame down to a point.
function boltPath(from, to, rand) {
  let pts = [from.clone(), to.clone()];
  let rough = from.distanceTo(to) * 0.18;
  for (let level = 0; level < 6; level++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const mid = a.clone().lerp(b, 0.5);
      mid.x += (rand() - 0.5) * rough; mid.y += (rand() - 0.5) * rough * 0.4; mid.z += (rand() - 0.5) * rough * 0.3;
      next.push(mid, b);
    }
    pts = next;
    rough *= 0.55;
  }
  return pts;
}

export async function createChrome(ctx) {
  const letters = await getBase();
  const uniforms = {
    ...ctx.shared, ...ctx.plate,
    uFlat: { value: new Array(MAX_LETTERS).fill(0) },
    uHeat: { value: new Array(MAX_LETTERS).fill(0) },
    uGone: { value: new Array(MAX_LETTERS).fill(0) },
    uFlash: ctx.flash, uFlashColor: ctx.flashColor,
  };
  const material = new ShaderMaterial({ vertexShader: SOLID_VERT, fragmentShader: FRAG, uniforms });
  const root = new Object3D();
  const items = letters.map((l) => {
    const mesh = new Mesh(solidFor(l, ctx.coarse), material);
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(mesh);
    root.add(holder);
    const r = Math.sin(l.index * 91.7) * 0.5 + 0.5;
    return { holder, mesh, letter: l, half: l.half, pivot: l.pivot, strike: new Vector3((r - 0.5) * l.halfW, l.half * (0.2 + 0.6 * r), 0.2 * l.size), reach: Math.hypot(l.halfW, l.half) * 2.3 };
  });

  // A small pool of bolts: a bright core and a wide soft glow.
  const lineMats = [];
  const mk = (w, color, op) => { const m = new LineMaterial({ color, linewidth: w, transparent: true, opacity: op, depthWrite: false, depthTest: false }); m.resolution.copy(ctx.lineRes); lineMats.push(m); return m; };
  const bolts = Array.from({ length: 6 }, () => {
    const core = new Line2(new LineGeometry(), mk(2.4, 0xf2f7ff, 1));
    const glow = new Line2(new LineGeometry(), mk(7, 0x6f9bff, 0.3));
    [core, glow].forEach((l) => { l.visible = false; l.renderOrder = 20; l.frustumCulled = false; root.add(l); });
    return { core, glow, t0: -1e9, life: 0 };
  });
  let rseed = 7;
  const rand = () => { rseed = (rseed * 16807) % 2147483647; return rseed / 2147483647; };
  const tmp = new Vector3();
  function strike(it, now, strength = 1) {
    const b = bolts.reduce((a, x) => (x.t0 < a.t0 ? x : a));
    tmp.copy(it.strike).add(new Vector3(...it.pivot));
    const from = new Vector3(tmp.x + (rand() - 0.5) * 5, 7.5, 1.5);
    const pos = boltPath(from, tmp, rand).flatMap((p) => [p.x, p.y, p.z]);
    b.core.geometry.dispose(); b.glow.geometry.dispose();
    b.core.geometry = new LineGeometry().setPositions(pos);
    b.glow.geometry = new LineGeometry().setPositions(pos);
    // Mostly electric blue, now and then violet or red.
    const pick = rand();
    const tone = pick < 0.68 ? [0x6f9bff, 0xf2f7ff, [0.55, 0.7, 1.0]] : pick < 0.85 ? [0xb06bff, 0xf6eaff, [0.72, 0.45, 1.0]] : [0xff4d6a, 0xffe8ec, [1.0, 0.35, 0.45]];
    b.glow.material.color.setHex(tone[0]); b.core.material.color.setHex(tone[1]); b.tone = tone[2];
    b.t0 = now; b.life = 280 + rand() * 160; b.strength = strength;
  }

  // Other scenes can call down one more bolt (the laser's first cut on each word is struck by it).
  ctx.bolt = (worldPos, now) => {
    const it = { strike: root.worldToLocal(worldPos.clone()), pivot: [0, 0, 0] };
    strike(it, now, 1.2);
  };
  const u = uniforms;
  const struck = new Array(MAX_LETTERS).fill(false);
  let lastAmbient = 0;
  let active = false;
  return {
    key: 'chrome', name: 'Chrome', tone: 'light', bg: 3, root, items, materials: [material, ...lineMats],
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); },
    reset() { u.uPlateR.value.fill(99); u.uFlat.value.fill(0); u.uHeat.value.fill(0); u.uGone.value.fill(0); struck.fill(false); },
    setActive(a) { active = a; },
    setBackdrop(a) { ctx.rain.value = a; },
    tick(t, now) {
      // Now and then a small bolt crackles down while chrome is on screen.
      if (active && now - lastAmbient > 900 + rand() * 1400) { lastAmbient = now; strike(items[Math.floor(rand() * items.length)], now, 0.45); }
      let flash = 0;
      bolts.forEach((b) => {
        const age = now - b.t0;
        const on = age >= 0 && age < b.life;
        const flick = on ? (0.55 + 0.45 * Math.sin(age * 0.09) * Math.sin(age * 0.23 + 1)) * (1 - age / b.life) : 0;
        b.core.visible = b.glow.visible = on && flick > 0.05;
        b.core.material.opacity = Math.min(1, flick * 1.4) * (b.strength ?? 1);
        b.glow.material.opacity = 0.4 * flick * (b.strength ?? 1);
        flash = Math.max(flash, flick * (b.strength ?? 1));
      });
      ctx.flash.value = flash;
      const lead = bolts.reduce((a, x) => ((x.core.visible && (now - x.t0) < (now - (a?.t0 ?? -1e9))) ? x : a), null);
      if (lead?.tone) ctx.flashColor.value.set(...lead.tone);
    },
    morphIn(i, m, now) {
      if (m <= 0) { u.uPlateR.value[i] = 0; struck[i] = false; u.uHeat.value[i] = 0; u.uGone.value[i] = 0; u.uFlat.value[i] = 0; return; }
      if (!struck[i]) { struck[i] = true; strike(items[i], now); }
      u.uStrike.value[i].copy(items[i].strike);
      u.uPlateR.value[i] = m >= 1 ? 99 : (1 - Math.pow(1 - m, 2.2)) * items[i].reach;
    },
    morphOut(i, m) {
      // Quick: the laser's beam heats the chrome, it presses flat and burns away under the cut.
      u.uHeat.value[i] = Math.min(1, m / 0.22);
      u.uFlat.value[i] = Math.min(1, Math.max(0, (m - 0.08) / 0.25));
      u.uGone.value[i] = Math.min(1, Math.max(0, (m - 0.25) / 0.2));
    },
  };
}
