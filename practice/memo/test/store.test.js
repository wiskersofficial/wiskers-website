// Node tests for the memo's reader state: no browser, no bundled content.
//   node --test --test-reporter=tap practice/memo/test/store.test.js
// Expected states are written out whole, not built from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import { initialState, reduce, createStore } from "../store.js";

const deepFreeze = (s) => {
  Object.freeze(s.opened);
  Object.freeze(s.asked);
  if (s.check) Object.freeze(s.check);
  return Object.freeze(s);
};

// T1
test("initialState is the documented shape", () => {
  assert.deepEqual(initialState(), {
    role: null, manager: false, step: 0, stop: 0, opened: [], asked: [],
    check: null, emailView: false, lens: "understood", pane: "you"
  });
});

// T2
test("a role choice sets role and leaves the input alone", () => {
  const before = initialState();
  const after = reduce(before, { kind: "choice", id: "role", value: "sales" });
  assert.deepEqual(after, {
    role: "sales", manager: false, step: 0, stop: 0, opened: [], asked: [],
    check: null, emailView: false, lens: "understood", pane: "you"
  });
  assert.deepEqual(before, {
    role: null, manager: false, step: 0, stop: 0, opened: [], asked: [],
    check: null, emailView: false, lens: "understood", pane: "you"
  });
});

// T3
test("manager reads yes/true as true and no as false", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "choice", id: "manager", value: "yes" }).manager, true);
  assert.equal(reduce(s, { kind: "choice", id: "manager", value: true }).manager, true);
  assert.equal(reduce(s, { kind: "choice", id: "manager", value: "no" }).manager, false);
});

// T4
test("dives keep first-seen order and no duplicate", () => {
  const a = reduce(initialState(), { kind: "dive", id: "why" });
  const b = reduce(a, { kind: "dive", id: "what" });
  const c = reduce(b, { kind: "dive", id: "why" });
  assert.deepEqual(c.opened, ["why", "what"]);
  assert.equal(c, b);
});

// T5
test("the same question is only recorded once", () => {
  const a = reduce(initialState(), { kind: "choice", id: "ask", value: "pay" });
  const b = reduce(a, { kind: "choice", id: "ask", value: "pay" });
  assert.deepEqual(b.asked, ["pay"]);
  assert.equal(b, a);
});

// T6
test("the check is marked against the right option", () => {
  const s = initialState();
  const right = reduce(s, { kind: "choice", id: "check", value: "pod" }, { rightId: "pod" });
  assert.deepEqual(right.check, { choice: "pod", correct: true });
  const wrong = reduce(s, { kind: "choice", id: "check", value: "sales" }, { rightId: "pod" });
  assert.deepEqual(wrong.check, { choice: "sales", correct: false });
});

// T7
test("pane only takes its two names", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "choice", id: "pane", value: "sender" }).pane, "sender");
  assert.equal(reduce(s, { kind: "choice", id: "pane", value: "nonsense" }), s);
});

// T8
test("lens only takes its three names", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "tune", id: "lens", value: "worries" }).lens, "worries");
  assert.equal(reduce(s, { kind: "tune", id: "lens", value: "x" }), s);
});

// T9
test("the timeline stop is rounded and clamped to 0..2", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "tune", id: "timeline", value: 5 }).stop, 2);
  assert.equal(reduce(s, { kind: "tune", id: "timeline", value: -1 }).stop, 0);
  assert.equal(reduce(s, { kind: "tune", id: "timeline", value: 1.4 }).stop, 1);
});

// T10
test("the step is rounded and clamped to 0..5", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "step", id: "step", value: 9 }).step, 5);
  assert.equal(reduce(s, { kind: "step", id: "step", value: 2 }).step, 2);
});

// T11
test("the email beat turns the sender view on and off", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "beat", id: "email", value: "on" }).emailView, true);
  assert.equal(reduce(s, { kind: "beat", id: "email", value: "off" }).emailView, false);
});

// T12
test("an unknown kind returns the same state object", () => {
  const s = initialState();
  assert.equal(reduce(s, { kind: "foo", id: "bar" }), s);
});

// T13
test("reduce never writes to a frozen state", () => {
  const s = deepFreeze(initialState());
  assert.doesNotThrow(() => {
    reduce(s, { kind: "dive", id: "why" });
    reduce(s, { kind: "choice", id: "ask", value: "pay" });
    reduce(s, { kind: "choice", id: "manager", value: "yes" });
    reduce(s, { kind: "choice", id: "check", value: "pod" }, { rightId: "pod" });
    reduce(s, { kind: "tune", id: "timeline", value: 2 });
    reduce(s, { kind: "beat", id: "email", value: "on" });
  });
  assert.deepEqual(s, initialState());
});

// T14
test("the store notifies live subscribers in order and only on change", () => {
  const store = createStore({ rightId: "pod" });
  const calls = [];
  const offA = store.subscribe((s) => calls.push(["a", s.role]));
  store.subscribe((s) => calls.push(["b", s.manager]));
  const offC = store.subscribe(() => calls.push(["c", null]));
  offC();

  const first = store.emit({ kind: "choice", id: "role", value: "sales" });
  assert.deepEqual(calls, [["a", "sales"], ["b", false]]);
  assert.equal(store.get(), first);
  assert.equal(first.role, "sales");

  calls.length = 0;
  const again = store.emit({ kind: "foo", id: "x" });
  assert.equal(again, first);
  assert.deepEqual(calls, []);

  offA();
  store.emit({ kind: "choice", id: "manager", value: "yes" });
  assert.deepEqual(calls, [["b", true]]);
});
