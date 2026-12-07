/* Raises the same event the Bagel slices raise, so a collector can listen later:
 * { v, slice, kind, id, value, at } on window.bagelSignal and as a "bagel:signal" event.
 * Nothing in this page sends it anywhere. */

const KINDS = ["choice", "dive", "look", "tune", "beat", "end", "step", "rest"];

export function signal(kind, id, value = null) {
  if (!KINDS.includes(kind)) throw new Error("signal kind must be one of " + KINDS.join(", "));
  const n = {
    v: 1,
    slice: document.documentElement.dataset.slice || "memo",
    kind,
    id: String(id),
    value: value == null ? null : String(value),
    at: Date.now()
  };
  (window.bagelSignal = window.bagelSignal || []).push(n);
  window.dispatchEvent(new CustomEvent("bagel:signal", { detail: n }));
  return n;
}
