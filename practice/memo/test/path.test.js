// Node tests for the guided path: the five steps, their words, and what the
// reveal says the reader got and the sender learned. No browser, no DOM.
//   node --test --test-reporter=tap practice/memo/test/path.test.js
// Expected values are written out as literals, not built from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextStep, prevStep, stepInfo, revealModel } from "../path.js";

const content = JSON.parse(readFileSync(new URL("../content.json", import.meta.url), "utf8"));
const salesStats = { perTeam: { sales: { n: 50, opened: 41, wrong: 14 } } };

const deepFreeze = (v) => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const inner of Object.values(v)) deepFreeze(inner);
  }
  return v;
};

// T1
test("next and back stop at the five steps", () => {
  assert.equal(nextStep(1), 2);
  assert.equal(nextStep(5), 5);
  assert.equal(nextStep(0), 1);
  assert.equal(prevStep(5), 4);
  assert.equal(prevStep(1), 1);
  assert.equal(prevStep(0), 1);
});

// T2
test("each step has one label and one hint from the content", () => {
  assert.deepEqual(stepInfo(1, content), {
    label: "Read",
    hint: "Start with the part that matters for you.",
    index: 1,
    total: 5
  });
  assert.equal(stepInfo(5, content).label, "Reveal");
  assert.equal(stepInfo(0, content), null);
  assert.equal(stepInfo(6, content), null);
});

// T3
test("no check yet: the reveal says not yet and nothing was misread", () => {
  const model = revealModel({ check: null, role: "sales" }, content, salesStats);
  assert.equal(model.got, content.board.readValues.notYet);
  assert.equal(model.misread, null);
});

// T4
test("a right answer: the reveal says so, with the team's invented numbers", () => {
  const model = revealModel({ check: { choice: "pod", correct: true }, role: "sales" }, content, salesStats);
  assert.equal(model.got, content.check.right);
  assert.equal(model.misread, null);
  assert.deepEqual(model.lines, [
    "41 of 50 people in Sales opened the memo. 14 of them misread the week 5 question.",
    "These numbers are invented."
  ]);
});

// T5
test("a wrong answer: the reveal names the misreading", () => {
  const model = revealModel({ check: { choice: "sales", correct: false }, role: "sales" }, content, salesStats);
  assert.equal(model.got, content.check.wrong);
  assert.equal(model.misread, "thinks onboarding still sits with Sales");
});

// T6
test("no role: no sender line", () => {
  const model = revealModel({ check: null, role: null }, content, salesStats);
  assert.deepEqual(model.lines, []);
});

// T7
test("the reveal reads its inputs and writes to none", () => {
  const state = deepFreeze({ check: { choice: "sales", correct: false }, role: "sales" });
  const frozen = deepFreeze(JSON.parse(JSON.stringify(content)));
  const stats = deepFreeze({ perTeam: { sales: { n: 50, opened: 41, wrong: 14 } } });
  const model = revealModel(state, frozen, stats);
  assert.equal(model.misread, "thinks onboarding still sits with Sales");
  assert.deepEqual(state, { check: { choice: "sales", correct: false }, role: "sales" });
  assert.deepEqual(frozen, content);
  assert.deepEqual(stats, { perTeam: { sales: { n: 50, opened: 41, wrong: 14 } } });
});
