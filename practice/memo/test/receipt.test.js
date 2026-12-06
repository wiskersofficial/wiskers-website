// Node tests for the receipt: a one-page layout of what the reader took from
// the memo. No browser: the builder is pure and every pixel width is injected.
//   node --test --test-reporter=tap practice/memo/test/receipt.test.js
// Expected values are written out, not built from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wrapText, buildReceipt } from "../receipt.js";

const content = JSON.parse(readFileSync(new URL("../content.json", import.meta.url), "utf8"));
// ten pixels a character, so the 940 px limit is 94 characters
const measure = (t) => t.length * 10;

const deepFreeze = (v) => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const inner of Object.values(v)) deepFreeze(inner);
  }
  return v;
};

const salesState = { role: "sales", check: { choice: "pod", correct: true }, asked: ["head"] };
const salesStats = { perTeam: { sales: { n: 50, opened: 41, wrong: 14 } } };

// T1
test("wrapText fills a line while it fits and leaves a long word alone", () => {
  assert.deepEqual(wrapText("one two three", 50, measure), ["one", "two", "three"]);
  assert.deepEqual(wrapText("one two three", 70, measure), ["one two", "three"]);
  assert.deepEqual(wrapText("", 50, measure), []);
  assert.deepEqual(wrapText("abcdefghijkl", 50, measure), ["abcdefghijkl"]);
});

// T2
test("the receipt is one fixed page with a frame and the you dot", () => {
  const receipt = buildReceipt(salesState, content, salesStats, measure);
  assert.equal(receipt.width, 1080);
  assert.equal(receipt.height, 1350);
  assert.equal(receipt.background, "#F3EFE6");
  assert.deepEqual(receipt.frame, { x: 24, y: 24, w: 1032, h: 1302, colour: "#D8D0BE" });
  assert.deepEqual(receipt.marks, [{ kind: "dot", x: 1010, y: 70, r: 14, colour: "#C8641E" }]);
});

// T3
test("the sales receipt says what was taken, in words from the content", () => {
  const receipt = buildReceipt(salesState, content, salesStats, measure);
  const texts = receipt.lines.map((l) => l.text);
  assert.ok(texts.includes(content.receipt.title));
  assert.ok(texts.includes(content.receipt.sub));
  assert.ok(!texts.includes(content.receipt.sitLabel));
  assert.ok(texts.includes(content.receipt.sitLabel.toUpperCase()));
  assert.ok(texts.includes("Sales"));
  assert.ok(texts.includes(content.receipt.right));
  assert.ok(texts.includes("1. Eight onboarding people move to Care in week 4."));
  assert.ok(texts.includes("What happens to the Head of Support?"));
  assert.ok(
    texts.includes("41 of 50 people in Sales opened the memo. 14 of them misread the week 5 question."),
  );
  assert.ok(texts.includes(content.receipt.senderTag));
  assert.ok(texts.includes(content.receipt.foot));
});

// T4
test("the check line is the not-yet, right or wrong word", () => {
  const quiet = buildReceipt({ role: "sales", check: null, asked: [] }, content, salesStats, measure);
  const right = buildReceipt(salesState, content, salesStats, measure);
  const wrong = buildReceipt(
    { role: "sales", check: { choice: "sales", correct: false }, asked: [] },
    content,
    salesStats,
    measure,
  );
  const body = (receipt) => receipt.lines[receipt.lines.findIndex((l) => l.text === content.receipt.checkLabel.toUpperCase()) + 1].text;
  assert.equal(body(quiet), content.board.readValues.notYet);
  assert.equal(body(right), content.receipt.right);
  assert.equal(body(wrong), content.receipt.wrong);
});

// T5
test("the open question is the first one the memo never answered", () => {
  const body = (asked) => {
    const receipt = buildReceipt({ role: "sales", check: null, asked }, content, salesStats, measure);
    const label = receipt.lines.findIndex((l) => l.text === content.receipt.openLabel.toUpperCase());
    return receipt.lines[label + 1].text;
  };
  assert.equal(body([]), content.receipt.openNone);
  assert.equal(body(["pay"]), content.receipt.openNone);
  assert.equal(body(["pay", "more"]), "Will there be more changes?");
});

// T6
test("no role drops the sit and remember sections, not the rest", () => {
  const receipt = buildReceipt({ role: null, check: null, asked: [] }, content, salesStats, measure);
  const texts = receipt.lines.map((l) => l.text);
  assert.ok(!texts.some((t) => t.startsWith("1. ")));
  assert.ok(!texts.includes(content.receipt.sitLabel.toUpperCase()));
  assert.ok(!texts.includes(content.receipt.rememberLabel.toUpperCase()));
  assert.ok(!texts.includes(""));
  assert.ok(texts.includes(content.receipt.checkLabel.toUpperCase()));
  assert.ok(texts.includes(content.receipt.openLabel.toUpperCase()));
});

// T7
test("a wrapped line never runs past the text width", () => {
  const receipt = buildReceipt(salesState, content, salesStats, measure);
  for (const line of receipt.lines) {
    if (!line.text.includes(" ")) continue;
    assert.ok(measure(line.text, line.font) <= 940, line.text);
  }
});

// T8
test("lines run down the page in order and stop short of the footer", () => {
  const receipt = buildReceipt(salesState, content, salesStats, measure);
  const footer = receipt.lines[receipt.lines.length - 1];
  assert.equal(footer.text, content.receipt.foot);
  assert.equal(footer.y, 1290);
  for (let i = 1; i < receipt.lines.length; i++) {
    assert.ok(receipt.lines[i].y > receipt.lines[i - 1].y, receipt.lines[i].text);
  }
  const bodyTops = receipt.lines.slice(0, -1).map((l) => l.y);
  assert.ok(Math.max(...bodyTops) < 1250);
});

// T9
test("buildReceipt reads its four inputs and writes to none", () => {
  const state = deepFreeze({ role: "sales", check: { choice: "pod", correct: true }, asked: ["head"] });
  const frozen = deepFreeze(JSON.parse(JSON.stringify(content)));
  const stats = deepFreeze({ perTeam: { sales: { n: 50, opened: 41, wrong: 14 } } });
  buildReceipt(state, frozen, stats, measure);
  assert.deepEqual(state, { role: "sales", check: { choice: "pod", correct: true }, asked: ["head"] });
  assert.deepEqual(frozen, content);
  assert.deepEqual(stats, { perTeam: { sales: { n: 50, opened: 41, wrong: 14 } } });
});
