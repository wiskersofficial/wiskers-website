/* The guided path: five steps from reading the memo to seeing what the sender
 * learned. nextStep(), prevStep(), stepInfo() and revealModel() are pure data, so
 * Node can test them; mountPath() is the bar at the foot of the reader and takes
 * every word from content.path and content.ui. The reveal itself is the reader's
 * side of the page, so main.js draws it. */

const STEPS = 5;

export function nextStep(step) {
  return Math.min(step + 1, STEPS);
}

export function prevStep(step) {
  return Math.max(step - 1, 1);
}

export function stepInfo(step, content) {
  const entry = step >= 1 && step <= STEPS ? content.path[step - 1] : null;
  if (!entry) return null;
  return { label: entry.label, hint: entry.hint, index: step, total: content.path.length };
}

/* what the reader got, and the one sentence the sender could write about people
 * in their team; the misreading is quoted from the check option they chose */
export function revealModel(state, content, stats) {
  const check = state.check || null;
  const got = check === null ? content.board.readValues.notYet : check.correct ? content.check.right : content.check.wrong;

  let misread = null;
  if (check !== null && !check.correct) {
    const option = content.check.options.find((o) => o.id === check.choice);
    if (option && option.misread) misread = option.misread;
  }

  const lines = [];
  const role = content.roles.find((r) => r.id === state.role) || null;
  if (role) {
    const team = content.teams[role.team];
    const counts = (stats.perTeam && stats.perTeam[role.team]) || { n: 0, opened: 0, wrong: 0 };
    lines.push(
      content.receipt.senderLine
        .replace("{opened}", counts.opened)
        .replace("{total}", counts.n)
        .replace("{team}", team.label)
        .replace("{wrong}", counts.wrong)
    );
    lines.push(content.receipt.senderTag);
  }

  return { got, misread, lines };
}

export function mountPath(root, store, content, hooks = {}) {
  const bar = document.createElement("div");
  bar.id = "pathBar";
  bar.className = "path-bar";

  const text = document.createElement("div");
  text.className = "path-text";
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  const label = document.createElement("p");
  label.className = "path-label";
  const hint = document.createElement("p");
  hint.className = "path-hint";
  text.append(kicker, label, hint);

  const acts = document.createElement("div");
  acts.className = "path-acts";
  const back = document.createElement("button");
  back.type = "button";
  back.id = "pathBack";
  back.textContent = content.ui.back;
  const next = document.createElement("button");
  next.type = "button";
  next.id = "pathNext";
  next.className = "primary";
  next.textContent = content.ui.next;
  acts.append(back, next);

  bar.append(text, acts);
  /* last child of the reader, so it can sit against the bottom edge of the pane */
  root.append(bar);

  let step = store.get().step;

  function draw() {
    const info = stepInfo(step, content);
    bar.hidden = info === null;
    if (!info) return;
    kicker.textContent = content.ui.stepWord + " " + info.index + " " + content.ui.of + " " + info.total;
    label.textContent = info.label;
    hint.textContent = info.hint;
    back.disabled = step <= 1;
    next.hidden = step >= STEPS;
  }

  /* the store holds the step, so the sender's board reads the same number */
  function move(value) {
    store.emit({ kind: "step", id: "path", value });
    if (hooks.onStep) hooks.onStep(store.get().step);
  }

  back.addEventListener("click", () => move(prevStep(store.get().step)));
  next.addEventListener("click", () => move(nextStep(store.get().step)));

  draw();
  const off = store.subscribe((state) => {
    if (state.step === step) return;
    step = state.step;
    draw();
  });

  return {
    destroy() {
      off();
      bar.remove();
    }
  };
}
