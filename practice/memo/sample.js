/* Picks well-spread points from a picture of the word, so the opening dots have
 * somewhere to assemble. Pure: it reads a row-by-row alpha mask, never the DOM,
 * never Math.random, and never writes to the array it is given. */

/* alpha holds w * h opacities; a pixel is lit above the halfway mark. The n
 * survivors are taken by a partial shuffle, so each lit pixel is equally
 * likely and no pixel is picked twice. Points come back as fractions of the
 * picture, at the middle of their pixel. */
export function samplePoints(alpha, w, h, n, rand) {
  const idx = [];
  for (let i = 0; i < w * h; i += 1) {
    if (alpha[i] > 127) idx.push(i);
  }
  if (idx.length < n) throw new Error("not enough lit pixels");
  for (let i = 0; i < n; i += 1) {
    const j = i + Math.floor(rand() * (idx.length - i));
    const swap = idx[i];
    idx[i] = idx[j];
    idx[j] = swap;
  }
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const p = idx[i];
    points.push([((p % w) + 0.5) / w, (Math.floor(p / w) + 0.5) / h]);
  }
  return points;
}

/* Nudges points apart so no two crowd each other, but never off a lit pixel, so
 * letters keep their shape. Pure and deterministic: neighbours within `radius`
 * pixels push each other, `iterations` times; a push into the dark is ignored. */
export function spreadPoints(points, alpha, w, h, iterations, radius) {
  const lit = (x, y) => {
    const c = Math.floor(x);
    const r = Math.floor(y);
    return c >= 0 && c < w && r >= 0 && r < h && alpha[r * w + c] > 127;
  };
  let p = points.map(([x, y]) => [x * w, y * h]);
  for (let it = 0; it < iterations; it += 1) {
    p = p.map(([x, y], i) => {
      let fx = 0;
      let fy = 0;
      for (let j = 0; j < p.length; j += 1) {
        if (j === i) continue;
        const dx = x - p[j][0];
        const dy = y - p[j][1];
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < radius) {
          const k = (radius - d) / radius / d;
          fx += dx * k;
          fy += dy * k;
        }
      }
      const nx = x + fx * radius * 0.5;
      const ny = y + fy * radius * 0.5;
      return lit(nx, ny) ? [nx, ny] : [x, y];
    });
  }
  return p.map(([x, y]) => [x / w, y / h]);
}
