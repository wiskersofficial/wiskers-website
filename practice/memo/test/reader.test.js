// Node tests for the reader's block order: no browser, no DOM.
//   node --test --test-reporter=tap practice/memo/test/reader.test.js
// Expected orders are written out as literals, not built from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { orderBlocks } from "../reader.js";

const content = JSON.parse(fs.readFileSync(new URL("../content.json", import.meta.url), "utf8"));
const blocks = content.blocks;

// every block id in content.json order
const IDS = ["why", "what", "me", "manager", "onboarding", "reports", "when", "next"];

const deepFreeze = (v) => {
  if (v && typeof v === "object") {
    Object.values(v).forEach(deepFreeze);
    Object.freeze(v);
  }
  return v;
};

// T1
test("sales, not a manager: Sales parts next to the shared ones", () => {
  assert.deepEqual(orderBlocks(blocks, "sales", false, []), ["why", "what", "me", "onboarding", "when", "next", "manager", "reports"]);
});

// T2
test("engineering, not a manager: Reports comes forward", () => {
  assert.deepEqual(orderBlocks(blocks, "engineering", false, []), ["why", "what", "me", "reports", "when", "next", "manager", "onboarding"]);
});

// T3
test("finance or people, a manager: the manager block is mine", () => {
  assert.deepEqual(orderBlocks(blocks, "other", true, []), ["why", "what", "me", "manager", "when", "next", "onboarding", "reports"]);
});

// T4
test("support, not a manager: Support counts as one of the moved teams", () => {
  assert.deepEqual(orderBlocks(blocks, "support", false, []), ["why", "what", "me", "onboarding", "when", "next", "manager", "reports"]);
});

// T5
test("customer success, a manager: manager and Onboarding both come early", () => {
  assert.deepEqual(orderBlocks(blocks, "success", true, []), ["why", "what", "me", "manager", "onboarding", "when", "next", "reports"]);
});

// T6
test("no role yet: only the everyone blocks that are not manager-only", () => {
  assert.deepEqual(orderBlocks(blocks, null, false, []), ["why", "what", "me", "when", "next", "manager", "onboarding", "reports"]);
});

// T7
test("every role and manager setting keeps all eight blocks", () => {
  for (const role of ["support", "success", "sales", "engineering", "other"]) {
    for (const manager of [true, false]) {
      const got = orderBlocks(blocks, role, manager, []);
      assert.deepEqual([...got].sort(), [...IDS].sort());
      assert.equal(got.length, 8);
    }
  }
});

// T8
test("the blocks it is given are not changed", () => {
  const given = deepFreeze(JSON.parse(JSON.stringify(blocks)));
  orderBlocks(given, "support", true, []);
  assert.deepEqual(given, JSON.parse(JSON.stringify(blocks)));
});

// T9
test("the opened list does not change the order", () => {
  assert.deepEqual(orderBlocks(blocks, "sales", false, ["why"]), orderBlocks(blocks, "sales", false, []));
});
