/* motion.js 0.1.0: small helpers for taste in motion, all pure functions of p.
   Replaces what GSAP and ScrollTrigger would give us (about 46 KB), in under 2 KB, without
   fighting the shared timeline. Sources for the numbers: taste/README.md (Emil Kowalski's
   skills, MIT; scroll-craft cue contract, MIT). Needs nothing; adds Bagel.motion. */
(function () {
  var B = (window.Bagel = window.Bagel || {});
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function remap(p, a, b) { return b === a ? (p >= b ? 1 : 0) : clamp01((p - a) / (b - a)); }
  // cubic-bezier(x1, y1, x2, y2) -> fn(t): solve x(s) = t by Newton then bisection, return y(s).
  function bezier(x1, y1, x2, y2) {
    function A(a1, a2) { return 1 - 3 * a2 + 3 * a1; }
    function Bc(a1, a2) { return 3 * a2 - 6 * a1; }
    function C(a1) { return 3 * a1; }
    function calc(t, a1, a2) { return ((A(a1, a2) * t + Bc(a1, a2)) * t + C(a1)) * t; }
    function slope(t, a1, a2) { return 3 * A(a1, a2) * t * t + 2 * Bc(a1, a2) * t + C(a1); }
    return function (x) {
      x = clamp01(x); if (x === 0 || x === 1) return x;
      var t = x;
      for (var i = 0; i < 6; i++) { var s = slope(t, x1, x2); if (Math.abs(s) < 1e-6) break; t -= (calc(t, x1, x2) - x) / s; }
      if (t < 0 || t > 1 || Math.abs(calc(t, x1, x2) - x) > 1e-4) { var lo = 0, hi = 1; t = x; for (var j = 0; j < 30; j++) { var v = calc(t, x1, x2); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } }
      return calc(t, y1, y2);
    };
  }
  var ease = {
    out: bezier(0.23, 1, 0.32, 1),        // enter and exit (default)
    expo: bezier(0.16, 1, 0.3, 1),        // crisp
    inout: bezier(0.77, 0, 0.175, 1),     // movement on screen, morphs, wipes
    sheet: bezier(0.32, 0.72, 0, 1),      // panels and drawers
    linear: function (t) { return clamp01(t); },
    spring: function (t) { t = clamp01(t); return 1 - Math.exp(-6 * t) * Math.cos(t * 4.2 * Math.PI * 0.5 + 0) * (1 - t * 0.2); },
    steps: function (n) { return function (t) { return Math.min(1, Math.floor(clamp01(t) * n) / (n - 1 || 1)); }; }
  };
  // Cue window (scroll-craft): fade in over rampIn, hold, fade out over rampOut, inside [from, to].
  // greet=true starts fully visible (a hero). Returns 0..1 opacity.
  function cue(p, from, to, rampIn, rampOut, greet) {
    var len = to - from, ri = (rampIn == null ? 0.3 : rampIn) * len, ro = (rampOut == null ? 0.3 : rampOut) * len;
    if (p < from || p > to) return 0;
    var a = greet ? 1 : ease.out(remap(p, from, from + ri));
    var b = to >= 1 ? 1 : 1 - ease.out(remap(p, to - ro, to));
    return Math.min(a, b);
  }
  // Parallax offset in px for a layer at depth d (0.2 far to 1.2 near) across range px.
  function parallax(p, depth, range, p0) { return -(p - (p0 || 0)) * depth * range; }
  // Stagger: progress of item i of n inside [a, b], each item taking `span` of the window.
  function stagger(p, a, b, i, n, span) { span = span || 0.4; var step = n > 1 ? (1 - span) / (n - 1) : 0; return remap(remap(p, a, b), i * step, i * step + span); }
  // Entry transform for an element arriving with progress t (Emil: never from scale 0).
  function enter(t, dy, fromScale) { t = ease.out(t); var s = (fromScale || 0.96) + (1 - (fromScale || 0.96)) * t; return { opacity: t, transform: 'translateY(' + ((1 - t) * (dy == null ? 8 : dy)) + 'px) scale(' + s + ')' }; }
  B.motion = { version: '0.1.0', clamp01: clamp01, remap: remap, bezier: bezier, ease: ease, cue: cue, parallax: parallax, stagger: stagger, enter: enter };
})();
