/* The memo's reader state as pure data: initialState() names the shape,
 * reduce() applies one event without ever writing to the state it is given, and
 * createStore() holds the result so a second pane can read and subscribe. No
 * browser, no bundled content, so Node can test it. ctx.rightId is the id of the
 * correct check option; it is the only thing reduce needs from outside. */

const LENSES = ["understood", "worries", "managers"];
const PANES = ["you", "sender"];

export function initialState() {
  return {
    role: null, manager: false, step: 0, stop: 0, opened: [], asked: [],
    check: null, emailView: false, lens: "understood", pane: "you"
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* true only for a number that can be rounded into range; anything else keeps
 * the old state instead of writing NaN into it */
function rounded(value, lo, hi) {
  const n = Math.round(value);
  return Number.isFinite(n) ? clamp(n, lo, hi) : null;
}

export function reduce(state, event, ctx = {}) {
  const id = event.id;

  if (event.kind === "choice") {
    if (id === "role") return { ...state, role: event.value };
    if (id === "manager") return { ...state, manager: event.value === true || event.value === "yes" };
    if (id === "ask") {
      return state.asked.includes(event.value) ? state : { ...state, asked: [...state.asked, event.value] };
    }
    if (id === "check") return { ...state, check: { choice: event.value, correct: event.value === ctx.rightId } };
    if (id === "pane") return PANES.includes(event.value) ? { ...state, pane: event.value } : state;
    return state;
  }

  if (event.kind === "dive") {
    return state.opened.includes(id) ? state : { ...state, opened: [...state.opened, id] };
  }

  if (event.kind === "tune") {
    if (id === "lens") return LENSES.includes(event.value) ? { ...state, lens: event.value } : state;
    if (id === "timeline") {
      const stop = rounded(event.value, 0, 2);
      return stop === null ? state : { ...state, stop };
    }
    return state;
  }

  if (event.kind === "step") {
    const step = rounded(event.value, 0, 5);
    return step === null ? state : { ...state, step };
  }

  if (event.kind === "beat") {
    return id === "email" ? { ...state, emailView: event.value === "on" } : state;
  }

  return state;
}

export function createStore(ctx = {}) {
  let state = initialState();
  let subscribers = [];

  return {
    get() {
      return state;
    },
    emit(event) {
      const next = reduce(state, event, ctx);
      if (next === state) return state;
      state = next;
      for (const fn of subscribers.slice()) fn(state);
      return state;
    },
    subscribe(fn) {
      subscribers = [...subscribers, fn];
      return () => {
        subscribers = subscribers.filter((f) => f !== fn);
      };
    }
  };
}
