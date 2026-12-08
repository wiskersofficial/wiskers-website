// Laser cut: the headline is cut out of a dark acrylic sheet. Beams from above trace each letter's outline,
// leaving a glowing kerf and throwing sparks; then the cut letter pops forward and light shows through the hole.
// Leaves by flipping each piece over: its back is paper (the paper style finishes the flip).
import { Mesh, Object3D, ShaderMaterial, ShapeGeometry, ExtrudeGeometry, Vector3, Points, BufferGeometry, BufferAttribute, AdditiveBlending, Sprite, SpriteMaterial, CanvasTexture } from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { getBase } from '../text.js';

const PIECE_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
const PIECE_FRAG = /* glsl */ `
uniform float uHot;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vec3 N = normalize(vN), V = normalize(-vV);
  float front = smoothstep(0.6, 0.9, abs(N.z));
  vec3 L = normalize(vec3(-0.4, 0.7, 0.6));
  vec3 c = vec3(0.10, 0.06, 0.08) + vec3(0.35, 0.22, 0.26) * pow(max(dot(reflect(-L, N), V), 0.0), 18.0);
  c += vec3(0.16, 0.1, 0.12) * smoothstep(0.2, 0.8, vP.y * 0.5 + 0.5) * front;
  // Laser-burnt edges glow on the cut walls.
  c = mix(c, vec3(1.0, 0.45, 0.28) * (0.55 + 0.6 * uHot), (1.0 - front));
  gl_FragColor = vec4(c, 1.0);
}
`;
const GLOW_FRAG = /* glsl */ `
uniform float uOpacity;
void main() { gl_FragColor = vec4(vec3(1.0, 0.5, 0.42) * 1.25, uOpacity); }
`;
const SPARK_VERT = /* glsl */ `
attribute float aLife;
varying float vLife;
void main() { vLife = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (2.0 + 5.0 * aLife) * (12.0 / -mv.z) * ${'1.0'}; gl_Position = projectionMatrix * mv; }
`;
const SPARK_FRAG = /* glsl */ `
varying float vLife;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vLife <= 0.0) discard;
  vec3 c = mix(vec3(1.0, 0.35, 0.15), vec3(1.0, 0.95, 0.75), vLife);
  gl_FragColor = vec4(c, (1.0 - d * 2.0) * vLife);
}
`;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.2, 'rgba(255,170,120,0.85)'); r.addColorStop(1, 'rgba(255,90,70,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export async function createLaser(ctx) {
  const letters = await getBase();
  const root = new Object3D();
  const lineMats = [];
  const mk = (w, color, op) => { const m = new LineMaterial({ color, linewidth: w, transparent: true, opacity: op, depthWrite: false }); m.resolution.copy(ctx.lineRes); lineMats.push(m); return m; };
  const glowTex = glowTexture();
  const pieceMats = [];
  const items = letters.map((l) => {
    const contours = l.contours(10);
    const seg = [], path = [];
    contours.forEach(({ pts }) => { for (let i = 0; i < pts.length - 1; i++) { const a = new Vector3(pts[i].x, pts[i].y, 0.01), b = new Vector3(pts[i + 1].x, pts[i + 1].y, 0.01); seg.push(a.x, a.y, a.z, b.x, b.y, b.z); path.push([a, b]); } });
    const kerf = new LineSegments2(new LineSegmentsGeometry().setPositions(seg), mk(1.8, 0xffb08a, 1));
    kerf.material.dashed = true; kerf.material.gapSize = 1e5; kerf.material.dashSize = 0;
    kerf.computeLineDistances();
    const ends = kerf.geometry.attributes.instanceDistanceEnd;
    const total = ends.getX(ends.count - 1);
    const pm = new ShaderMaterial({ vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, uniforms: { uHot: { value: 1 } } });
    pieceMats.push(pm);
    const piece = new Mesh(new ExtrudeGeometry(l.shapes, { depth: 0.07 * l.size, curveSegments: 6, bevelEnabled: false }), pm);
    piece.geometry.translate(0, 0, -0.035 * l.size);
    const glow = new Mesh(new ShapeGeometry(l.shapes, 6), new ShaderMaterial({ vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: GLOW_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false, uniforms: { uOpacity: { value: 0 } } }));
    glow.position.z = -0.08;
    const pieceHolder = new Object3D();
    pieceHolder.add(piece);
    const beam = new Line2(new LineGeometry().setPositions([0, 0, 0, 0, 1, 0]), mk(2.2, 0xfff1e6, 0.95));
    const beamGlow = new Line2(new LineGeometry().setPositions([0, 0, 0, 0, 1, 0]), mk(10, 0xff6a50, 0.4));
    const head = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    head.scale.setScalar(0.55);
    [beam, beamGlow, head].forEach((o) => { o.visible = false; o.frustumCulled = false; o.renderOrder = 15; });
    const holder = new Object3D();
    holder.position.set(...l.pivot);
    holder.add(glow, kerf, pieceHolder, beam, beamGlow, head);
    root.add(holder);
    return { holder, mesh: pieceHolder, piece, pieceHolder, glow, kerf, total, path, beam, beamGlow, head, letter: l, half: l.half, pivot: l.pivot, tilt: [(Math.sin(l.index * 3.1) * 0.12), (Math.cos(l.index * 2.3) * 0.14)] };
  });

  // Sparks: one shared particle system.
  const SPARKS = 500;
  const sPos = new Float32Array(SPARKS * 3), sVel = new Float32Array(SPARKS * 3), sLife = new Float32Array(SPARKS);
  const sGeo = new BufferGeometry();
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3));
  sGeo.setAttribute('aLife', new BufferAttribute(sLife, 1));
  const sparks = new Points(sGeo, new ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  sparks.frustumCulled = false;
  sparks.renderOrder = 16;
  root.add(sparks);
  let sNext = 0;
  const emit = (p, n) => {
    for (let k = 0; k < n; k++) {
      const j = sNext; sNext = (sNext + 1) % SPARKS;
      sPos[j * 3] = p.x; sPos[j * 3 + 1] = p.y; sPos[j * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 3;
      sVel[j * 3] = Math.cos(a) * s; sVel[j * 3 + 1] = Math.abs(Math.sin(a)) * s * 0.8 + 0.5; sVel[j * 3 + 2] = Math.random() * 2;
      sLife[j] = 1;
    }
  };

  const tmp = new Vector3(), world = new Vector3();
  const headAt = (it, d) => {
    let acc = 0;
    for (const [a, b] of it.path) { const len = a.distanceTo(b); if (acc + len >= d) return tmp.lerpVectors(a, b, (d - acc) / Math.max(len, 1e-6)); acc += len; }
    return tmp.copy(it.path[it.path.length - 1][1]);
  };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const back = (t) => { const k = 2.2; return 1 + (k + 1) * Math.pow(t - 1, 3) + k * Math.pow(t - 1, 2); };
  const cutting = new Set();
  function setCut(it, k) {
    it.kerf.material.dashSize = k * it.total * 1.001;
    const on = k > 0 && k < 1;
    [it.beam, it.beamGlow, it.head].forEach((o) => { o.visible = on; });
    if (on) {
      const h = headAt(it, k * it.total);
      it.head.position.copy(h);
      const src = [h.x + 0.6, h.y + 7, h.z + 3];
      it.beam.geometry.setPositions([...src, h.x, h.y, h.z]);
      it.beamGlow.geometry.setPositions([...src, h.x, h.y, h.z]);
      cutting.add(it);
    } else cutting.delete(it);
  }
  function setPop(it, p) {
    it.piece.visible = p > 0;
    it.pieceHolder.position.z = 0.3 * p;
    it.pieceHolder.rotation.set(it.tilt[0] * p, it.tilt[1] * p, 0);
    it.glow.material.uniforms.uOpacity.value = clamp01(p) * 0.85;
  }

  return {
    key: 'laser', name: 'Laser cut', tone: 'light', bg: 6, root, items, materials: [sparks.material, ...pieceMats, ...lineMats, items[0].glow.material],
    resize() { lineMats.forEach((m) => m.resolution.copy(ctx.lineRes)); },
    reset() { items.forEach((it) => { setCut(it, 1); setPop(it, 1); it.kerf.material.opacity = 0.55; it.pieceHolder.rotation.y = it.tilt[1]; it.pieceHolder.visible = true; }); },
    tick(t, now, dt) {
      cutting.forEach((it) => { world.copy(it.head.position).add(new Vector3(...it.pivot)); emit(world, 3); });
      for (let j = 0; j < SPARKS; j++) {
        if (sLife[j] <= 0) continue;
        sVel[j * 3 + 1] -= 9 * dt;
        sPos[j * 3] += sVel[j * 3] * dt; sPos[j * 3 + 1] += sVel[j * 3 + 1] * dt; sPos[j * 3 + 2] += sVel[j * 3 + 2] * dt;
        sLife[j] -= dt * 1.6;
      }
      sGeo.attributes.position.needsUpdate = true;
      sGeo.attributes.aLife.needsUpdate = true;
    },
    morphIn(i, m) {
      const it = items[i];
      it.pieceHolder.visible = true;
      it.kerf.material.opacity = 1 - 0.45 * clamp01((m - 0.7) / 0.3);
      setCut(it, clamp01(m / 0.68));
      setPop(it, m <= 0.7 ? 0 : back(clamp01((m - 0.7) / 0.3)));
      pieceMats[i].uniforms.uHot.value = 1 - clamp01((m - 0.7) / 0.3) * 0.6;
    },
    // Flip the piece over; at the half-way point the paper style takes over with the other face.
    morphOut(i, m) {
      const it = items[i];
      const f = clamp01(m / 0.5);
      it.pieceHolder.rotation.y = it.tilt[1] + f * f * (Math.PI / 2 - it.tilt[1]);
      it.pieceHolder.visible = f < 1;
      it.kerf.material.opacity = 0.55 * (1 - clamp01(m / 0.6));
      it.glow.material.uniforms.uOpacity.value = 0.85 * (1 - clamp01(m / 0.7));
      setCut(it, 1);
    },
  };
}
