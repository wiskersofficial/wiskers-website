// Node tests for the mask sampler: no browser, no content, no imports.
//   node --test --test-reporter=tap practice/memo/test/sample.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { samplePoints } from "../sample.js";

// a seeded generator, so "random" points can be checked exactly
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// T1
test("a zero generator walks the lit pixels in order", () => {
  assert.deepEqual(samplePoints([255, 255, 255], 3, 1, 2, () => 0), [
    [0.16666666666666666, 0.5],
    [0.5, 0.5],
  ]);
});

// T2
test("a generator near one swaps the picks around", () => {
  assert.deepEqual(samplePoints([255, 255, 255], 3, 1, 2, () => 0.99), [
    [0.8333333333333334, 0.5],
    [0.16666666666666666, 0.5],
  ]);
});

// T3
test("dark pixels are skipped in a two-row picture", () => {
  assert.deepEqual(samplePoints([255, 0, 255, 0, 255, 255], 3, 2, 3, () => 0), [
    [0.16666666666666666, 0.25],
    [0.8333333333333334, 0.25],
    [0.5, 0.75],
  ]);
});

// T4
test("alpha 127 is not lit and 128 is", () => {
  assert.deepEqual(samplePoints([127, 128], 2, 1, 1, () => 0), [[0.75, 0.5]]);
});

// T5
test("too few lit pixels is an error", () => {
  assert.throws(() => samplePoints([255, 0, 0, 0], 2, 2, 2, () => 0), {
    message: "not enough lit pixels",
  });
});

// T6
test("fifty points out of a full picture are distinct and inside it", () => {
  const w = 20;
  const h = 10;
  const alpha = new Array(w * h).fill(255);
  const points = samplePoints(alpha, w, h, 50, mulberry32(1));
  assert.equal(points.length, 50);
  const seen = new Set(points.map(([x, y]) => `${x},${y}`));
  assert.equal(seen.size, 50);
  for (const [x, y] of points) {
    assert.ok(x > 0 && x < 1);
    assert.ok(y > 0 && y < 1);
  }
});

// T7
test("the same seed picks the same points", () => {
  const w = 20;
  const h = 10;
  const alpha = new Array(w * h).fill(255);
  assert.deepEqual(
    samplePoints(alpha, w, h, 50, mulberry32(1)),
    samplePoints(alpha, w, h, 50, mulberry32(1)),
  );
});

// T8
test("the alpha array is left alone", () => {
  const alpha = Object.freeze([255, 0, 255, 255]);
  samplePoints(alpha, 2, 2, 2, mulberry32(3));
  assert.deepEqual(alpha, [255, 0, 255, 255]);
});

import { spreadPoints } from "../sample.js";

test("spreadPoints pushes two close points apart", () => {
  const alpha = new Array(20).fill(255);
  const start = [[5.5 / 20, 0.5], [6.5 / 20, 0.5]];
  const out = spreadPoints(start, alpha, 20, 1, 5, 6);
  assert.ok((out[1][0] - out[0][0]) * 20 > 1);
});

test("spreadPoints never leaves a lit pixel, and keeps the count", () => {
  const alpha = [255, 255, 255, 0, 0, 0, 255, 255, 255, 255];
  const start = [[0.15, 0.5], [0.25, 0.5], [0.75, 0.5], [0.85, 0.5]];
  const out = spreadPoints(start, alpha, 10, 1, 8, 4);
  assert.equal(out.length, 4);
  for (const [x] of out) assert.ok(alpha[Math.floor(x * 10)] > 127);
});

test("spreadPoints is deterministic and does not change its input", () => {
  const alpha = new Array(20).fill(255);
  const start = Object.freeze([Object.freeze([0.3, 0.5]), Object.freeze([0.35, 0.5])]);
  assert.deepEqual(spreadPoints(start, alpha, 20, 1, 4, 6), spreadPoints(start, alpha, 20, 1, 4, 6));
});
