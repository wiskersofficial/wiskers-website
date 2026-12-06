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
