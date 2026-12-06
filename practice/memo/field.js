import { evaluate, teamColour } from "./model.js";
import { omegaFor, springStep } from "./spring.js";

/* The living picture: one dot per person, drawn straight to WebGL (no library).
 * The memo's timeline t (0 = week 1, 1 = week 4, 2 = month 3) decides where
 * every dot stands; the camera, colours and highlights ease towards targets.
 * Before any of that the dots can spell the company name and glide into place,
 * and the whole picture leans a little towards the pointer. */

const DOT_VERT = `
attribute vec2 a_p;
attribute float a_s;
attribute vec4 a_c;
attribute vec2 a_k;
uniform vec2 uRes;
varying vec4 v_c;
varying vec2 v_k;
void main() {
  gl_Position = vec4(a_p.x / uRes.x * 2.0 - 1.0, 1.0 - a_p.y / uRes.y * 2.0, 0.0, 1.0);
  gl_PointSize = a_s;
  v_c = a_c;
  v_k = a_k;
}`;

const DOT_FRAG = `
precision mediump float;
uniform float uTime;
varying vec4 v_c;
varying vec2 v_k;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float d = length(uv);
  if (d > 1.0) discard;
  float core = 1.0 - smoothstep(0.34, 0.42, d);
  float glow = exp(-d * d * 8.0) * 0.55;
  vec3 col = v_c.rgb;
  float a = (core + glow) * v_c.a;
  if (v_k.x > 0.5 && v_k.x < 1.5) {
    float ring = 1.0 - smoothstep(0.0, 0.05, abs(d - 0.62));
    a = max(a, ring * 0.85 * v_c.a);
  }
  if (v_k.x > 1.5) {
    col = mix(col, vec3(1.0), 0.75);
    float ring = 1.0 - smoothstep(0.0, 0.04, abs(d - 0.6));
    float t = fract(uTime * 0.55 + v_k.y);
    float pulse = (1.0 - smoothstep(0.0, 0.05, abs(d - (0.46 + t * 0.52)))) * (1.0 - t);
    a = max(max(a, ring * 0.9), pulse * 0.9);
  }
  gl_FragColor = vec4(col, a);
}`;

const DUST_VERT = `
attribute vec3 a_seed;
uniform vec2 uRes;
uniform vec2 uAnchor;
uniform vec2 uCenter;
uniform float uScale;
uniform float uTime;
uniform float uDpr;
varying float v_a;
void main() {
  vec2 w = vec2(a_seed.x * 1.7, a_seed.y * 1.3);
  w += vec2(sin(uTime * 0.07 + a_seed.z * 40.0), cos(uTime * 0.05 + a_seed.z * 31.0)) * 0.05;
  vec2 px = uAnchor + vec2(w.x - uCenter.x * 0.5, -(w.y - uCenter.y * 0.5)) * uScale * 0.85;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
  gl_PointSize = (1.0 + a_seed.z * 1.6) * uDpr;
  v_a = 0.06 + 0.1 * a_seed.z;
}`;

const DUST_FRAG = `
precision mediump float;
varying float v_a;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float a = (1.0 - smoothstep(0.5, 1.0, length(uv))) * v_a;
  gl_FragColor = vec4(0.62, 0.72, 0.95, a);
}`;

const LINE_VERT = `
attribute vec3 a_p;
uniform vec2 uRes;
varying float v_a;
void main() {
  gl_Position = vec4(a_p.x / uRes.x * 2.0 - 1.0, 1.0 - a_p.y / uRes.y * 2.0, 0.0, 1.0);
  v_a = a_p.z;
}`;

const LINE_FRAG = `
precision mediump float;
uniform vec3 uColour;
varying float v_a;
void main() {
  gl_FragColor = vec4(uColour, v_a);
}`;

const STRIDE = 9;
const DUST = 1500;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

export function createField(canvas, { people, calm, onFrame }) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false });
  if (!gl) return null;

  const dotProg = program(gl, DOT_VERT, DOT_FRAG);
  const dustProg = program(gl, DUST_VERT, DUST_FRAG);
  const lineProg = program(gl, LINE_VERT, LINE_FRAG);
  const maxPoint = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];

  const dotBuf = gl.createBuffer();
  const dotData = new Float32Array(people.length * STRIDE);
  const dustBuf = gl.createBuffer();
  const dustData = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustData[i * 3] = Math.random() * 2 - 1;
    dustData[i * 3 + 1] = Math.random() * 2 - 1;
    dustData[i * 3 + 2] = Math.random();
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
  gl.bufferData(gl.ARRAY_BUFFER, dustData, gl.STATIC_DRAW);

  const SEG = 28;
  const lineBuf = gl.createBuffer();
  const lineData = new Float32Array((SEG + 1) * 3);

  const loc = {
    dot: { p: gl.getAttribLocation(dotProg, "a_p"), s: gl.getAttribLocation(dotProg, "a_s"), c: gl.getAttribLocation(dotProg, "a_c"), k: gl.getAttribLocation(dotProg, "a_k"), res: gl.getUniformLocation(dotProg, "uRes"), time: gl.getUniformLocation(dotProg, "uTime") },
    dust: { seed: gl.getAttribLocation(dustProg, "a_seed"), res: gl.getUniformLocation(dustProg, "uRes"), anchor: gl.getUniformLocation(dustProg, "uAnchor"), centre: gl.getUniformLocation(dustProg, "uCenter"), scale: gl.getUniformLocation(dustProg, "uScale"), time: gl.getUniformLocation(dustProg, "uTime"), dpr: gl.getUniformLocation(dustProg, "uDpr") },
    line: { p: gl.getAttribLocation(lineProg, "a_p"), res: gl.getUniformLocation(lineProg, "uRes"), colour: gl.getUniformLocation(lineProg, "uColour") }
  };

  const state = {
    t: 0,
    cam: { cx: 0, cy: 0.07, zoom: 1, x0: 0, y0: 0, x1: 1, y1: 1, ew: 2.4, eh: 1.85 },
    target: { cx: 0, cy: 0.07, zoom: 1, x0: 0, y0: 0, x1: 1, y1: 1, ew: 2.4, eh: 1.85 },
    follow: null,
    you: -1,
    mgr: false,
    colours: null,
    dim: 0,
    dimTarget: 0,
    tilt: { x: 0, y: 0 },
    tiltNow: { x: 0, y: 0 },
    asm: null,
    pulses: new Map(),
    w: 1,
    h: 1,
    dpr: 1,
    pos: people.map(() => ({ x: 0, y: 0, a: 1 }))
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    state.dpr = dpr;
    state.w = w;
    state.h = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  const baseScale = () => Math.min((state.cam.x1 - state.cam.x0) / state.cam.ew, (state.cam.y1 - state.cam.y0) / state.cam.eh);
  const anchorX = () => (state.cam.x0 + state.cam.x1) / 2;
  const anchorY = () => (state.cam.y0 + state.cam.y1) / 2;

  /* world -> CSS pixels; the pointer tilt moves the camera centre off its usual spot */
  function project(x, y) {
    const s = baseScale() * state.cam.zoom;
    return [anchorX() + (x - state.cam.cx - state.tiltNow.x) * s, anchorY() - (y - state.cam.cy - state.tiltNow.y) * s];
  }

  function arrange(dt) {
    if (state.follow != null) {
      const p = state.pos[state.follow];
      state.target.cx = p.x;
      state.target.cy = p.y;
    }
    const k = calm ? 1 : 1 - Math.exp(-dt * 5);
    for (const key of Object.keys(state.cam)) state.cam[key] += (state.target[key] - state.cam[key]) * k;
    state.dim += (state.dimTarget - state.dim) * (calm ? 1 : 1 - Math.exp(-dt * 4));
    /* the tilt eases in on the camera's clock; calm never tilts at all */
    const tk = calm ? 0 : 1 - Math.exp(-dt * 5);
    state.tiltNow.x += (state.tilt.x - state.tiltNow.x) * tk;
    state.tiltNow.y += (state.tilt.y - state.tiltNow.y) * tk;
  }

  /* The opening: everyone starts on a point of the word and holds it, then each
   * dot springs to wherever the timeline says it stands. Once all of them are
   * within a thousandth of a world unit of home and barely moving, the ordinary
   * evaluate() path takes over again. */
  function stepAssembly(dt, now) {
    const a = state.asm;
    if (!a) return;
    if (now - a.start < a.opts.holdMs) return;
    a.holding = false;
    const h = Math.min(0.05, dt);
    const omega = omegaFor(a.opts.settleMs);
    let settled = true;
    for (let i = 0; i < people.length; i++) {
      const s = a.spr[i];
      const e = evaluate(people[i], state.t, calm);
      const [x, vx] = springStep(s.x, s.vx, e.x, h, omega);
      const [y, vy] = springStep(s.y, s.vy, e.y, h, omega);
      s.x = x;
      s.vx = vx;
      s.y = y;
      s.vy = vy;
      if (Math.abs(x - e.x) > 0.002 || Math.abs(y - e.y) > 0.002 || Math.abs(vx) > 0.01 || Math.abs(vy) > 0.01) settled = false;
    }
    if (settled) state.asm = null;
  }

  function writeDots(time) {
    const s = baseScale() * state.cam.zoom;
    /* while the dots spell the word they are small, so the letters read; they grow back as they settle */
    let wordScale = 1;
    if (state.asm) {
      const left = performance.now() - state.asm.start - (state.asm.opts.holdMs ?? 0);
      wordScale = left <= 0 ? 0.5 : 0.5 + 0.5 * Math.min(1, left / (state.asm.opts.settleMs || 900));
    }
    const diameter = Math.max(2.4, Math.min(30, 0.036 * s * 0.8)) * wordScale;
    const wobble = calm || (state.asm && state.asm.holding) ? 0 : 0.004;
    let n = 0;
    people.forEach((p, i) => {
      const e = evaluate(p, state.t, calm);
      /* while assembling, the dot's place comes from the word or the spring */
      const at = state.asm ? state.asm.spr[i] : null;
      const x = (at ? at.x : e.x) + Math.sin(time * 1.3 + p.phase) * wobble;
      const y = (at ? at.y : e.y) + Math.cos(time * 1.1 + p.phase * 1.7) * wobble;
      state.pos[i].x = x;
      state.pos[i].y = y;
      state.pos[i].a = e.a;
      const [px, py] = project(x, y);
      const isYou = i === state.you;
      const isMgr = state.mgr && i === state.mgrId;
      const c = state.colours ? state.colours[i] : null;
      const rgb = c || [...teamColour[p.team], 0.92];
      let alpha = rgb[3] * e.a;
      let size = diameter;
      let style = 0;
      if (p.lead) {
        size *= 1.35;
        style = 1;
      }
      if (isYou) {
        size = diameter * 2.1;
        style = 2;
        alpha = 1;
      } else if (isMgr) {
        size = diameter * 1.7;
        style = 1;
        alpha = Math.max(alpha, 0.95);
      } else if (state.dim > 0.01) {
        alpha *= 1 - 0.62 * state.dim;
      }
      const pu = state.pulses.get(i);
      if (pu) {
        const k = (time * 1000 - pu.at) / pu.ms;
        if (k >= 1) state.pulses.delete(i);
        else if (calm) alpha = 1;
        else {
          const out = 1 - Math.pow(1 - k, 3);
          size *= 1.6 - 0.6 * out;
        }
      }
      const o = n * STRIDE;
      dotData[o] = px * state.dpr;
      dotData[o + 1] = py * state.dpr;
      dotData[o + 2] = Math.min(maxPoint, size * 2.4 * state.dpr);
      dotData[o + 3] = rgb[0];
      dotData[o + 4] = rgb[1];
      dotData[o + 5] = rgb[2];
      dotData[o + 6] = alpha;
      dotData[o + 7] = style;
      dotData[o + 8] = (i * 0.37) % 1;
      n++;
    });
    return n;
  }

  function drawDust(time) {
    gl.useProgram(dustProg);
    gl.uniform2f(loc.dust.res, canvas.width, canvas.height);
    gl.uniform2f(loc.dust.anchor, anchorX() * state.dpr, anchorY() * state.dpr);
    gl.uniform2f(loc.dust.centre, state.cam.cx + state.tiltNow.x * 2, state.cam.cy + state.tiltNow.y * 2);
    gl.uniform1f(loc.dust.scale, baseScale() * state.cam.zoom * state.dpr);
    gl.uniform1f(loc.dust.time, calm ? 0 : time);
    gl.uniform1f(loc.dust.dpr, state.dpr);
    gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
    gl.enableVertexAttribArray(loc.dust.seed);
    gl.vertexAttribPointer(loc.dust.seed, 3, gl.FLOAT, false, 12, 0);
    gl.drawArrays(gl.POINTS, 0, DUST);
    gl.disableVertexAttribArray(loc.dust.seed);
  }

  function drawLine() {
    if (state.you < 0 || !state.mgr) return;
    const a = state.pos[state.you];
    const b = state.pos[state.mgrId];
    const [ax, ay] = project(a.x, a.y);
    const [bx, by] = project(b.x, b.y);
    const mx = (ax + bx) / 2 + (by - ay) * 0.18;
    const my = (ay + by) / 2 - (bx - ax) * 0.18;
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const x = (1 - u) * (1 - u) * ax + 2 * (1 - u) * u * mx + u * u * bx;
      const y = (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * my + u * u * by;
      lineData[i * 3] = x * state.dpr;
      lineData[i * 3 + 1] = y * state.dpr;
      lineData[i * 3 + 2] = 0.15 + 0.7 * Math.sin(Math.PI * u) ** 0.6;
    }
    gl.useProgram(lineProg);
    gl.uniform2f(loc.line.res, canvas.width, canvas.height);
    gl.uniform3f(loc.line.colour, 1, 0.92, 0.72);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, lineData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(loc.line.p);
    gl.vertexAttribPointer(loc.line.p, 3, gl.FLOAT, false, 12, 0);
    gl.drawArrays(gl.LINE_STRIP, 0, SEG + 1);
    gl.disableVertexAttribArray(loc.line.p);
  }

  function drawDots(time, n) {
    gl.useProgram(dotProg);
    gl.uniform2f(loc.dot.res, canvas.width, canvas.height);
    gl.uniform1f(loc.dot.time, calm ? 0 : time);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
    gl.bufferData(gl.ARRAY_BUFFER, dotData, gl.DYNAMIC_DRAW);
    const f = 4;
    const stride = STRIDE * f;
    gl.enableVertexAttribArray(loc.dot.p);
    gl.vertexAttribPointer(loc.dot.p, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(loc.dot.s);
    gl.vertexAttribPointer(loc.dot.s, 1, gl.FLOAT, false, stride, 2 * f);
    gl.enableVertexAttribArray(loc.dot.c);
    gl.vertexAttribPointer(loc.dot.c, 4, gl.FLOAT, false, stride, 3 * f);
    gl.enableVertexAttribArray(loc.dot.k);
    gl.vertexAttribPointer(loc.dot.k, 2, gl.FLOAT, false, stride, 7 * f);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.disableVertexAttribArray(loc.dot.p);
    gl.disableVertexAttribArray(loc.dot.s);
    gl.disableVertexAttribArray(loc.dot.c);
    gl.disableVertexAttribArray(loc.dot.k);
  }

  let last = performance.now();
  let running = true;
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const time = now / 1000;
    arrange(dt);
    stepAssembly(dt, now);
    gl.clearColor(0.043, 0.059, 0.09, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    drawDust(time);
    const n = writeDots(time);
    drawLine();
    drawDots(time, n);
    if (onFrame) onFrame(dt);
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);

  return {
    setTime(t) {
      state.t = t;
    },
    get time() {
      return state.t;
    },
    /* where the field should sit, in CSS pixels, plus the camera centre and zoom */
    setView(v, instant) {
      Object.assign(state.target, v);
      if (instant) Object.assign(state.cam, state.target);
    },
    follow(id) {
      state.follow = id;
    },
    setYou(id, mgrId) {
      state.you = id;
      state.mgr = mgrId != null && mgrId >= 0;
      state.mgrId = mgrId;
    },
    setManager(mgrId) {
      state.mgr = mgrId != null && mgrId >= 0;
      state.mgrId = mgrId;
    },
    setColours(arr) {
      state.colours = arr;
    },
    dim(v) {
      state.dimTarget = v;
    },
    /* the opening: person i starts on points[i], holds for holdMs, then springs
     * to the timeline's place for them in about settleMs. The hold can be cut
     * short by setting opts.holdMs to 0. */
    assemble(points, opts = {}) {
      const spr = people.map((p, i) => {
        const pt = points[i];
        const e = pt ? null : evaluate(p, state.t, calm);
        return { x: pt ? pt[0] : e.x, y: pt ? pt[1] : e.y, vx: 0, vy: 0 };
      });
      state.asm = { start: performance.now(), opts, holding: true, spr };
    },
    get assembling() {
      return state.asm != null;
    },
    /* the picture leans towards the pointer: the camera centre drifts up to 0.03
     * world units, the dust twice as far, eased in like the camera itself */
    setTilt(nx, ny) {
      if (calm) return;
      const c = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
      state.tilt.x = c(nx) * 0.03;
      state.tilt.y = c(ny) * 0.03;
    },
    /* one person's dot flashes up to 1.6x and eases back to normal, or in calm
     * simply reads at full strength for a moment */
    pulse(id, ms = 600) {
      const i = Math.round(id);
      if (!(i >= 0 && i < people.length)) return;
      state.pulses.set(i, { at: performance.now(), ms: Number.isFinite(ms) && ms > 0 ? ms : 600 });
    },
    project,
    position: (id) => state.pos[id],
    get size() {
      return [state.w, state.h];
    },
    resize,
    stop() {
      running = false;
    }
  };
}
