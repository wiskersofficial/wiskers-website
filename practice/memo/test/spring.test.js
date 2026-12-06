// Node tests for the memo's spring: no browser, no content, no imports.
//   node --test --test-reporter=tap practice/memo/test/spring.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { springStep, omegaFor } from "../spring.js";

// T1
test("a zero step changes nothing", () => {
  assert.deepEqual(springStep(0, 0, 1, 0, 10), [0, 0]);
});

// T2
test("the first step moves a quarter of the way and keeps velocity", () => {
  assert.deepEqual(springStep(0, 0, 1, 0.1, 10), [0.25, 2.5]);
});

// T3
test("velocity carries the next step on", () => {
  assert.deepEqual(springStep(0.25, 2.5, 1, 0.1, 10), [0.5, 2.5]);
});

// T4
test("approaching the target slows the velocity", () => {
  const [x, v] = springStep(0.5, 2.5, 1, 0.1, 10);
  assert.ok(Math.abs(x - 0.6875) <= 1e-12);
  assert.ok(Math.abs(v - 1.875) <= 1e-12);
});

// T5
test("a spring already at rest on target stays there", () => {
  assert.deepEqual(springStep(1, 0, 1, 0.016, 8), [1, 0]);
});

// T6
test("a small step never overshoots and settles on target", () => {
  let x = 0;
  let v = 0;
  let prev = 0;
  for (let i = 0; i < 1000; i++) {
    const [nx, nv] = springStep(x, v, 1, 0.016, 8);
    assert.ok(nx <= 1, `overshot after ${i} steps`);
    assert.ok(nx >= prev, `moved backwards after ${i} steps`);
    prev = nx;
    x = nx;
    v = nv;
  }
  assert.ok(Math.abs(1 - x) <= 0.01, `ended at ${x}`);
});

// T7
test("a huge step stays finite and in range", () => {
  let x = 0;
  let v = 0;
  for (let i = 0; i < 20; i++) {
    const [nx, nv] = springStep(x, v, 1, 0.5, 8);
    assert.ok(Number.isFinite(nx), `not finite after ${i} steps`);
    assert.ok(nx >= 0 && nx <= 1, `out of range after ${i} steps: ${nx}`);
    x = nx;
    v = nv;
  }
});

// T8
test("omegaFor turns a settle time into an omega", () => {
  assert.ok(Math.abs(omegaFor(900) - 6.64 / 0.9) <= 1e-9);
});

// T9
test("omegaFor's omega settles within one percent in that time", () => {
  const omega = omegaFor(900);
  let x = 0;
  let v = 0;
  for (let i = 0; i < 900; i++) {
    const [nx, nv] = springStep(x, v, 1, 0.001, omega);
    x = nx;
    v = nv;
  }
  assert.ok(Math.abs(1 - x) <= 0.011, `ended at ${x}`);
});

// T10
test("a spring heading down from above works the same way", () => {
  assert.deepEqual(springStep(1, 0, 0, 0.1, 10), [0.75, -2.5]);
});
