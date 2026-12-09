/* Dropbox acquires Tigris Data (MSW26NO05002): Beats, Medium, six beats. Theme "the seam": one vertical fold on a warm-people / cool-agents duotone.
 * The beats table gives the peak (beat 4, the split) two shares of the scroll; every other beat one. Every piece is a pure function of p, so it scrubs both ways.
 * Peak span: p 3/7 to 5/7 (0.4286 to 0.7143). */
(function () {
  'use strict';
  var U = Bagel.util, M = Bagel.motion;
  var ORDER = ['deal', 'who', 'what', 'split', 'next', 'close'], SHARE = [1, 1, 1, 2, 1, 1], TOTAL = 7, BEATS = {};
  (function () { var s = 0; ORDER.forEach(function (k, i) { BEATS[k] = [s / TOTAL, (s + SHARE[i]) / TOTAL]; s += SHARE[i]; }); })();

  /* Spring step response, normalised to settle exactly at t = 1. `overshoot` is the first overshoot as a fraction of the travel
     (rolled signature: bounce 0.2, read as about 20 percent). Damping ratio from the overshoot; envelope reaches 1 percent at t = 1. */
  function spring(overshoot) {
    var l = Math.log(overshoot), z = -l / Math.sqrt(Math.PI * Math.PI + l * l), w = 4.6 / z, wd = w * Math.sqrt(1 - z * z), k = z * w / wd;
    return function (t) {
      t = M.clamp01(t); if (t === 0 || t === 1) return t;
      return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + k * Math.sin(wd * t)) * (1 - t * t * t);
    };
  }
  var RISE = spring(0.2);

  /* One write per value per frame, and only when it changed: transform, opacity, visibility. */
  function put(el, o, tf) {
    if (o != null) {
      var s = o < 0.001 ? '0' : o > 0.999 ? '1' : o.toFixed(3);
      if (el.__o !== s) { el.style.opacity = s; el.__o = s; }
      var v = s === '0' ? 'hidden' : 'visible';
      if (el.__v !== v) { el.style.visibility = v; el.__v = v; }
    }
    if (tf != null && el.__t !== tf) { el.style.transform = tf; el.__t = tf; }
  }
  /* Kinetic line: rises 16 px on the spring and fades in over its window; exits are a plain, quicker fade. */
  function line(el, tin, tout, calm, dy) {
    var o = M.ease.out(tin) * (1 - M.ease.out(tout));
    var y = calm ? 0 : (1 - RISE(tin)) * (dy == null ? 16 : dy);
    put(el, o, 'translate3d(0,' + y.toFixed(2) + 'px,0)');
  }

  var T = window.TIGRIS = {
    code: 'MSW26NO05002', beats: BEATS, order: ORDER, weight: { codeKB: null, mediaKB: 0 },
    spring: spring, put: put, line: line,
    W: 390, H: 844, top: null, art: null, pan: null, ctx: null,
    /* haptic with a visual twin at the call site; never in reduced motion */
    hap: function (name) { if (T.ctx && !T.ctx.reducedMotion()) T.ctx.haptic.play(name); }
  };

  T.mount = function (container, ctx) {
    container.innerHTML = '';
    T.ctx = ctx;
    var root = U.el('div', { 'class': 'tg' }, container);
    T.pan = U.el('div', { 'class': 'pan', 'aria-hidden': 'true' }, root);
    T.top = U.el('div', { 'class': 'top' }, root);
    T.art = U.el('div', { 'class': 'art' }, root);
    var resizers = [];
    function measure() { T.W = container.clientWidth || innerWidth; T.H = container.clientHeight || innerHeight; }
    measure();
    T.onResize = function (fn) { resizers.push(fn); };
    function resized() { measure(); resizers.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } }); }
    window.addEventListener('resize', resized);
    var mounted = [];
    /* seam mounts before split, so its art sits under the peak's panes */
    ['pan', 'seam', 'split', 'say'].forEach(function (name) {
      var f = Bagel.pieces[name]; if (!f) return;
      try { mounted.push(f(root, ctx, BEATS)); } catch (e) { console.error('piece ' + name + ' failed to mount:', e); }
    });
    return {
      destroy: function () {
        window.removeEventListener('resize', resized);
        mounted.forEach(function (m) { try { m && m.destroy && m.destroy(); } catch (e) {} });
        ctx.destroy && ctx.destroy();
        container.innerHTML = '';
      }
    };
  };
})();
