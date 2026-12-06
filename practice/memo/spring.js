/* A critically damped spring in one step, so dots can glide into place with
 * weight instead of sliding linearly. Pure maths: no browser, no content, no
 * imports, so Node can test it. The closed form is stable for any dt >= 0, even
 * a huge one, because it is evaluated as an implicit step rather than by
 * integrating forward. */

/* settleMs is how long a spring from rest should take to be within 1% of its
 * target; for a critically damped spring that happens at omega * t = 6.64. */
export function omegaFor(settleMs) {
  return 6.64 / (settleMs / 1000);
}

/* One implicit step of x'' = -omega^2 (x - target) - 2 omega x', solved for the
 * state at dt rather than advanced numerically. Returns [position, velocity]. */
export function springStep(x, v, target, dt, omega) {
  const f = 1 + 2 * dt * omega;
  const hoo = dt * omega * omega;
  const hhoo = dt * hoo;
  const inv = 1 / (f + hhoo);
  const nx = (f * x + dt * v + hhoo * target) * inv;
  const nv = (v + hoo * (target - x)) * inv;
  return [nx, nv];
}
