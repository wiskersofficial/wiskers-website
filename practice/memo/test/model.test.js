// Node tests for the memo's people model: no browser, no bundled content.
//   node --test --test-reporter=tap practice/memo/test/model.test.js
// golden.json holds 20 people's positions as the page had them before the model
// was given its content as an argument; it is a record, not a fixture to update.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createModel } from "../model-core.js";

const content = JSON.parse(readFileSync(new URL("../content.json", import.meta.url)));
const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url)));

const round9 = (v) => Math.round(v * 1e9) / 1e9;
const pos = (p) => p.pos.map(([x, y]) => [round9(x), round9(y)]);
const snapshot = (m) => m.people.map((p) => ({ id: p.id, team: p.team, pos: pos(p), alpha: p.alpha.slice() }));
const near = (a, b) => Math.abs(a - b) <= 1e-9;

// T1
test("two models built from the same content are identical", () => {
  assert.deepEqual(snapshot(createModel(content)), snapshot(createModel(content)));
});

// T2
test("the invented company has the same counts as before", () => {
  const m = createModel(content);
  const byTeam = {};
  for (const p of m.people) byTeam[p.team] = (byTeam[p.team] || 0) + 1;
  assert.deepEqual(byTeam, { sales: 50, support: 38, success: 24, platform: 42, reports: 4, other: 52 });
  assert.equal(m.people.length, 210);
  for (const [team, n] of Object.entries(byTeam)) {
    const leads = m.people.filter((p) => p.team === team && p.lead).length;
    assert.equal(leads, team === "reports" ? 0 : Math.floor(n / 8), team + " leads");
  }
  assert.deepEqual(m.leads.map((p) => p.id), m.people.filter((p) => p.lead).map((p) => p.id));
  const onboarding = m.people.filter((p) => p.onboarding);
  assert.equal(onboarding.length, 8);
  assert.ok(onboarding.every((p) => p.team === "sales"));
});

// T3
test("each person's cluster at each stop", () => {
  const m = createModel(content);
  for (const p of m.people) {
    assert.equal(m.clusterOf(p, 0), p.team, "stop 0 is the person's own team");
    const care = p.team === "support" || p.team === "success" || p.onboarding;
    const stop1 = p.head ? "gone" : care ? "care" : p.team;
    assert.equal(m.clusterOf(p, 1), stop1, "stop 1 for person " + p.id);
    const stop2 = p.head ? "gone" : p.team === "reports" ? "platform" : care ? "care" : p.team;
    assert.equal(m.clusterOf(p, 2), stop2, "stop 2 for person " + p.id);
  }
  const head = m.people.find((p) => p.head);
  assert.equal(m.clusterOf(head, 1), "gone");
  const report = m.people.find((p) => p.team === "reports");
  assert.equal(m.clusterOf(report, 2), "platform");
});

// T4
test("every position is finite and inside the field", () => {
  const m = createModel(content);
  for (const p of m.people) {
    for (let stop = 0; stop < 3; stop++) {
      const [x, y] = p.pos[stop];
      assert.ok(Number.isFinite(x) && Number.isFinite(y), "person " + p.id + " stop " + stop + " is finite");
      if (p.alpha[stop] === 1) {
        assert.ok(Math.abs(x) <= 1.3, "person " + p.id + " stop " + stop + " x " + x);
        assert.ok(Math.abs(y) <= 1.2, "person " + p.id + " stop " + stop + " y " + y);
      }
    }
  }
});

// T5
test("evaluate lands on each stop's recorded position", () => {
  const m = createModel(content);
  for (const p of m.people) {
    for (let stop = 0; stop < 3; stop++) {
      const e = m.evaluate(p, stop, false);
      assert.ok(near(e.x, p.pos[stop][0]), "person " + p.id + " stop " + stop + " x");
      assert.ok(near(e.y, p.pos[stop][1]), "person " + p.id + " stop " + stop + " y");
      assert.ok(near(e.a, p.alpha[stop]), "person " + p.id + " stop " + stop + " a");
    }
  }
});

// T6
test("portrait squeezes the layout once and restores it", () => {
  const m = createModel(content);
  const before = snapshot(m);
  assert.equal(m.setPortrait(true), true);
  const wide = snapshot(m);
  assert.notDeepEqual(wide, before, "portrait moves people");
  assert.equal(m.setPortrait(true), false, "already in portrait");
  assert.equal(m.setPortrait(false), true);
  assert.deepEqual(snapshot(m), before, "back to the wide layout");
});

// T7
test("two models keep their own portrait state", () => {
  const a = createModel(content);
  const b = createModel(content);
  const bBefore = snapshot(b);
  a.setPortrait(true);
  assert.deepEqual(snapshot(b), bBefore, "the other model is untouched");
  assert.notDeepEqual(snapshot(a), bBefore, "the model that was set did change");
});

// T8
test("20 people stand where they stood before the model took content", () => {
  const m = createModel(content);
  for (const g of golden) {
    const p = m.people.find((q) => q.id === g.id);
    assert.ok(p, "person " + g.id + " exists");
    assert.equal(p.team, g.team, "person " + g.id + " team");
    for (let stop = 0; stop < 3; stop++) {
      const [x, y] = g.pos[stop];
      assert.ok(near(p.pos[stop][0], x) && near(p.pos[stop][1], y), "person " + g.id + " stop " + stop);
    }
  }
});

// the thirty people the memo page names, as recorded in content.json
const NAMED = [
  ["sales", 0, "Amara Nwosu", "Account executive"],
  ["sales", 1, "Jonas Becker", "Sales team lead"],
  ["sales", 2, "Priya Raman", "Sales team lead"],
  ["sales", 3, "Tom Whitaker", "Sales team lead"],
  ["sales", 10, "Lucy Marsh", "Account executive"],
  ["sales", 20, "Diego Alvarez", "Sales development rep"],
  ["sales", 49, "Hannah Cole", "New starter in Sales"],
  ["support", 0, "Callum Reid", "Head of Support"],
  ["support", 1, "Fatima Qureshi", "Support team lead"],
  ["support", 2, "Ben Ashworth", "Support team lead"],
  ["support", 10, "Sofia Marin", "Support specialist"],
  ["support", 20, "Kwame Mensah", "Support specialist"],
  ["support", 30, "Ella Brandt", "Support specialist"],
  ["success", 0, "Dana Okoye", "Head of Customer Success"],
  ["success", 1, "Rhys Dalton", "Success team lead"],
  ["success", 8, "Mei Tan", "Customer success manager"],
  ["success", 15, "Oscar Lindqvist", "Customer success manager"],
  ["platform", 1, "Ines Moreau", "Engineering manager"],
  ["platform", 2, "Sam Okafor", "Engineering manager"],
  ["platform", 8, "Yuki Tanaka", "Platform engineer"],
  ["platform", 14, "Leo Fischer", "Platform engineer"],
  ["platform", 25, "Zara Hussain", "Site reliability engineer"],
  ["platform", 38, "Noah Bennett", "Platform engineer"],
  ["reports", 0, "Ruth Adeyemi", "Reporting engineer"],
  ["other", 1, "Grace Liu", "Finance lead"],
  ["other", 2, "Henrik Dahl", "People lead"],
  ["other", 7, "Marta Kowalski", "Finance analyst"],
  ["other", 15, "Isaac Boateng", "Recruiter"],
  ["other", 30, "Chloe Fraser", "Office manager"],
  ["other", 44, "Aiden Cho", "Payroll specialist"]
];

// T9
test("thirty people have a name, and no two share one", () => {
  const m = createModel(content);
  const named = m.people.filter((p) => p.name !== null);
  assert.equal(named.length, 30);
  assert.equal(new Set(named.map((p) => p.name)).size, 30);
});

// T10
test("each named person has the name and title for their team and place", () => {
  const m = createModel(content);
  for (const [team, index, name, title] of NAMED) {
    const p = m.people.filter((q) => q.team === team)[index];
    assert.ok(p, team + " " + index + " exists");
    assert.equal(p.name, name, team + " " + index + " name");
    assert.equal(p.title, title, team + " " + index + " title");
  }
});

// T11
test("the memo's own people are the head, the incoming lead and a new starter", () => {
  const m = createModel(content);
  assert.equal(m.people.find((p) => p.head).name, "Callum Reid");
  assert.equal(m.people.find((p) => p.dana).name, "Dana Okoye");
  const hannah = m.people.find((p) => p.name === "Hannah Cole");
  assert.ok(hannah, "Hannah Cole exists");
  assert.equal(hannah.onboarding, true);
});

// T12
test("every person has a unique label, numbered when unnamed", () => {
  const m = createModel(content);
  for (const p of m.people) {
    const numbered = "Colleague " + String(p.id + 1).padStart(3, "0");
    assert.equal(p.label, p.name === null ? numbered : p.name, "person " + p.id);
  }
  assert.equal(new Set(m.people.map((p) => p.label)).size, m.people.length);
});

// T13
test("a lead flag and a lead title always agree", () => {
  const m = createModel(content);
  const leadTitles = ["team lead", "Engineering manager", "Finance lead", "People lead"];
  for (const p of m.people) {
    if (p.name === null) continue;
    assert.equal(p.lead, leadTitles.some((end) => p.title.endsWith(end)), p.name + " (" + p.title + ")");
  }
});
