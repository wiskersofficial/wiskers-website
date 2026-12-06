// Node tests for the phone layout: which pane a scroll position has reached and
// when the sender's tab has earned a count. No browser, no bundled content.
//   node --test --test-reporter=tap practice/memo/test/layout.test.js
// Expected values are written out, not built from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import { paneFromScroll, badgeStep } from "../layout.js";
import { initialState, reduce } from "../store.js";

const deepFreeze = (s) => {
  Object.freeze(s.opened);
  Object.freeze(s.asked);
  if (s.check) Object.freeze(s.check);
  return Object.freeze(s);
};

// T1
test("the pane nearest the left edge is the one being read", () => {
  assert.equal(paneFromScroll(0, 375), "you");
  assert.equal(paneFromScroll(187, 375), "you");
  assert.equal(paneFromScroll(187.5, 375), "sender");
  assert.equal(paneFromScroll(375, 375), "sender");
  // a pane with no width gives nothing to divide: the second pane wins
  assert.equal(paneFromScroll(0, 0), "sender");
});

// T2
test("two identical states earn no count", () => {
  assert.equal(badgeStep(initialState(), initialState()), 0);
});

// T3
test("a block opened in the reader earns a count", () => {
  assert.equal(badgeStep(initialState(), reduce(initialState(), { kind: "dive", id: "why" })), 1);
});

// T4
test("a question asked earns a count", () => {
  assert.equal(badgeStep(initialState(), reduce(initialState(), { kind: "choice", id: "ask", value: "pay" })), 1);
});

// T5
test("the check answered earns a count, right or wrong", () => {
  const ctx = { rightId: "pod" };
  assert.equal(badgeStep(initialState(), reduce(initialState(), { kind: "choice", id: "check", value: "pod" }, ctx)), 1);
});

// T6
test("a new role changes who is reading, not what they did", () => {
  assert.equal(badgeStep(initialState(), reduce(initialState(), { kind: "choice", id: "role", value: "sales" })), 0);
});

// T7
test("moving the timeline changes the picture, not the reading", () => {
  assert.equal(badgeStep(initialState(), reduce(initialState(), { kind: "tune", id: "timeline", value: 1 })), 0);
});

// T8
test("badgeStep reads its two states and writes to neither", () => {
  const prev = deepFreeze(initialState());
  const next = deepFreeze(reduce(initialState(), { kind: "dive", id: "why" }));
  assert.equal(badgeStep(prev, next), 1);
  assert.deepEqual(prev, {
    role: null, manager: false, step: 0, stop: 0, opened: [], asked: [],
    check: null, emailView: false, lens: "understood", pane: "you"
  });
  assert.deepEqual(next, {
    role: null, manager: false, step: 0, stop: 0, opened: ["why"], asked: [],
    check: null, emailView: false, lens: "understood", pane: "you"
  });
});
