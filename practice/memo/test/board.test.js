// Node tests for the sender's four tiles: no browser, no DOM.
//   node --test --test-reporter=tap practice/memo/test/board.test.js
// Expected values are written out as literals, not built from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { computeBoard } from "../board.js";
import { initialState } from "../store.js";

const content = JSON.parse(fs.readFileSync(new URL("../content.json", import.meta.url), "utf8"));
const stats = { total: 210, opened: 150, correct: 100, wrong: 50 };

// the reader's real starting state, with one thing changed
const state = (over) => ({ ...initialState(), ...over });

const deepFreeze = (v) => {
  if (v && typeof v === "object") {
    Object.values(v).forEach(deepFreeze);
    Object.freeze(v);
  }
  return v;
};

const values = (board) => board.tiles.map((t) => t.value);

// T1
test("nothing done yet: the four tiles and the first headline", () => {
  const board = computeBoard(state({}), stats, content);
  assert.deepEqual(values(board), ["71%", "0 of 8", "0", "not yet"]);
  assert.deepEqual(board.tiles.map((t) => t.source), ["invented", "you", "you", "you"]);
  assert.deepEqual(board.tiles.map((t) => t.changed), [false, false, false, false]);
  assert.deepEqual(board.tiles.map((t) => t.id), ["opened", "parts", "questions", "read"]);
  assert.deepEqual(board.tiles.map((t) => t.label), ["Opened it", "Parts you read", "Open questions", "Read it right"]);
  assert.equal(board.headline, content.board.headlines[0]);
});

// T2
test("three parts opened: the parts tile moves and the headline follows it", () => {
  const first = computeBoard(state({}), stats, content);
  const board = computeBoard(state({ opened: ["why", "what", "me"] }), stats, content, first);
  assert.equal(board.tiles[1].value, "3 of 8");
  assert.deepEqual(board.tiles.map((t) => t.changed), [false, true, false, false]);
  assert.equal(board.headline, content.board.headlines[2]);
});

// T3
test("one part opened: the second headline", () => {
  const board = computeBoard(state({ opened: ["why"] }), stats, content);
  assert.equal(board.headline, content.board.headlines[1]);
});

// T4
test("questions counts only the ones the memo does not answer", () => {
  assert.equal(computeBoard(state({ asked: ["head"] }), stats, content).tiles[2].value, "1");
  assert.equal(computeBoard(state({ asked: ["pay"] }), stats, content).tiles[2].value, "0");
  assert.equal(computeBoard(state({ asked: ["head", "more"] }), stats, content).tiles[2].value, "2");
  assert.equal(computeBoard(state({ asked: ["head"] }), stats, content).headline, content.board.headlines[3]);
});

// T5
test("the check: yes, no, and the fourth headline", () => {
  const yes = computeBoard(state({ check: { choice: "pod", correct: true } }), stats, content);
  assert.equal(yes.tiles[3].value, "yes");
  const no = computeBoard(state({ check: { choice: "sales", correct: false } }), stats, content);
  assert.equal(no.tiles[3].value, "no");
  assert.equal(yes.headline, content.board.headlines[4]);
});

// T6
test("the last step outranks the check", () => {
  const board = computeBoard(state({ step: 5, check: { choice: "pod", correct: true } }), stats, content);
  assert.equal(board.headline, content.board.headlines[5]);
});

// T7
test("the company-wide number is the only invented tile", () => {
  const board = computeBoard(state({ opened: ["why"], asked: ["head"], check: { choice: "sales", correct: false } }), stats, content);
  assert.deepEqual(board.tiles.filter((t) => t.source === "invented").map((t) => t.id), ["opened"]);
});

// T8
test("the state, the stats and the previous board are left alone", () => {
  const prev = deepFreeze(computeBoard(state({}), stats, content));
  const given = deepFreeze(state({ opened: ["why", "what"], asked: ["head"], check: { choice: "pod", correct: true } }));
  const frozenStats = deepFreeze({ ...stats });
  computeBoard(given, frozenStats, content, prev);
  assert.deepEqual(given, state({ opened: ["why", "what"], asked: ["head"], check: { choice: "pod", correct: true } }));
  assert.deepEqual(frozenStats, { total: 210, opened: 150, correct: 100, wrong: 50 });
});

// T9
test("the same state again changes nothing", () => {
  const first = computeBoard(state({ opened: ["why"], asked: ["head"] }), stats, content);
  const second = computeBoard(state({ opened: ["why"], asked: ["head"] }), stats, content, first);
  assert.deepEqual(second.tiles.map((t) => t.changed), [false, false, false, false]);
  assert.deepEqual(values(second), values(first));
});
