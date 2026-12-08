// Paper: origami letters. Each letter is a faceted card with a centre crease; each word arrives
// folded up like an accordion and opens out. "experiences" cascades open letter by letter, like a pop-up card.
import { Mesh, Object3D, ShaderMaterial, Float32BufferAttribute, DoubleSide } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { COMMON } from '../shaders.js';
import { loadFont, placeLetters, extrudeLetter, MAX_LETTERS } from '../text.js';

const VERT = /* glsl */ `
attribute float aLetter;
attribute float aWord;
uniform float uCrease[${MAX_LETTERS}];
varying vec3 vV;
varying vec3 vO;
varying float vHero;
void main() {
  float th = uCrease[int(aLetter + 0.5)];
  vec3 p = position;
  // Mountain fold along the letter's vertical centre line.
  float a = p.x < 0.0 ? -th : th;
  float c = cos(a), s = sin(a);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vO = position;
  vHero = aWord > 0.5 && aWord < 1.5 ? 1.0 : 0.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = COMMON + /* glsl */ `
varying vec3 vV;
varying vec3 vO;
varying float vHero;
void main() {
  // Flat facets: the normal comes from the screen-space slope, so every fold reads as a crisp plane.
  vec3 N = normalize(cross(dFdx(vV), dFdy(vV)));
  vec3 V = normalize(-vV);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(vec3(-0.5, 0.7, 0.55));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  vec3 base = mix(vec3(0.985, 0.975, 0.95), CORAL * 1.04, vHero);
  vec3 c = base * (0.62 + 0.45 * diff);
  if (!gl_FrontFacing) c *= 0.82;
  c *= 0.95 + 0.07 * noise(vec3(gl_FragCoord.xy / uDpr * 0.25, 9.0));
  // A thin bright fold line along the crease.
  c += (1.0 - smoothstep(0.0, 0.012, abs(vO.x))) * 0.12;
  gl_FragColor = vec4(c, 1.0);
}
`;

const REST = 0.2;

export async function createPaper(ctx) {
  const font = await loadFont('paper');
  const { letters } = placeLetters([font, font, font], [1, 1.1, 1], { gap: 1.24 });
  const material = new ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, side: DoubleSide,
    uniforms: { ...ctx.shared, uCrease: { value: new Array(MAX_LETTERS).fill(REST) } },
  });
  const crease = material.uniforms.uCrease.value;
  const tess = new TessellateModifier(0.09, 8);
  const root = new Object3D();
  const items = letters.map((l) => {
    const ex = extrudeLetter(l, (size) => ({ depth: 0.035 * size, curveSegments: 2, bevelEnabled: false }));
    const geo = tess.modify(ex.geo);
    const n = geo.attributes.position.count;
    geo.setAttribute('aLetter', new Float32BufferAttribute(new Float32Array(n).fill(l.index), 1));
    geo.setAttribute('aWord', new Float32BufferAttribute(new Float32Array(n).fill(l.word), 1));
    const mesh = new Mesh(geo, material);
    mesh.position.y = ex.half;
    const holder = new Object3D();
    holder.add(mesh);
    root.add(holder);
    return { holder, mesh, letter: l, half: ex.half, pivot: ex.pivot, base: [ex.pivot[0], ex.pivot[1] - ex.half, 0] };
  });
  const words = [0, 1, 2].map((w) => items.filter((it) => it.letter.word === w));
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const back = (t) => { const k = 1.6; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  // Place a word as an accordion strip folded by `fold` (0 flat, 1 fully folded), centred where it sits flat.
  function accordion(list, fold, lift, rise) {
    const alpha = fold * 1.35;
    const xs = [];
    let x = 0;
    list.forEach((it, i) => {
      if (i > 0) x += (it.base[0] - list[i - 1].base[0]) * Math.cos(alpha);
      xs.push(x);
    });
    const flatCentre = (list[0].base[0] + list[list.length - 1].base[0]) / 2;
    const mid = (xs[0] + xs[xs.length - 1]) / 2;
    list.forEach((it, i) => {
      it.holder.position.set(flatCentre + xs[i] - mid, it.base[1] + lift, (i % 2) * Math.sin(alpha) * 0.5 * fold);
      it.holder.rotation.y = (i % 2 ? -1 : 1) * alpha * 0.9;
      it.holder.rotation.x = rise ? rise[i] : 0;
    });
  }

  return {
    key: 'paper', name: 'Paper', tone: 'light', bg: 4, bgMode: 4, root, items, materials: [material],
    reset() { [0, 1, 2].forEach((w) => { accordion(words[w], 0, 0); words[w].forEach((it) => { crease[it.letter.index] = REST; it.holder.scale.setScalar(1); }); }); },
    enter(w, u) {
      const list = words[w];
      if (w === 1) {
        // Pop-up cascade: each letter stands up from flat and its crease opens, one after another.
        const rise = list.map((it, i) => {
          const k = clamp01((u - 0.08 - i * 0.055) / 0.42);
          crease[it.letter.index] = REST + (1 - ease(k)) * (Math.PI / 2 - REST);
          it.holder.scale.setScalar(0.001 + 0.999 * Math.min(1, k * 4));
          return -(1 - back(k)) * Math.PI / 2;
        });
        accordion(list, 1 - ease(clamp01(u / 0.6)), 0, rise);
      } else {
        const k = clamp01(u / 0.75);
        accordion(list, 1 - back(k), (1 - ease(k)) * 1.6);
        list.forEach((it, i) => {
          const c = clamp01((u - 0.25 - i * 0.03) / 0.5);
          crease[it.letter.index] = REST + (1 - ease(c)) * (Math.PI / 2 - REST);
          it.holder.scale.setScalar(0.001 + 0.999 * Math.min(1, u * 5));
        });
      }
    },
    // Leave: creases close, the strip folds up and lifts away.
    exit(w, u) {
      const list = words[w];
      list.forEach((it, i) => { crease[it.letter.index] = REST + ease(clamp01((u - i * 0.02) / 0.5)) * (Math.PI / 2 - REST); });
      const f = ease(clamp01((u - 0.2) / 0.6));
      accordion(list, f, ease(clamp01((u - 0.45) / 0.55)) * 3.2);
      list.forEach((it) => it.holder.scale.setScalar(Math.max(0.001, 1 - clamp01((u - 0.7) / 0.3))));
    },
  };
}
