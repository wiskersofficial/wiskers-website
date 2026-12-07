/* The two screens: the memo on a phone and the sender's screen. Each can be
 * switched on or off, and a screen on its own fills the window. nextViews(),
 * fitViews(), viewName() and badgeStep() are pure data, so Node can test them;
 * mountLayout() is the DOM and takes every word from content.ui.
 *
 * A window is "compact" when it is short or narrow (a phone on its side): two
 * screens do not fit there, so exactly one shows and the toggles swap them. */

const COMPACT = "(max-width: 899.98px), (max-height: 559.98px)";

/* what pressing a toggle does. Nothing can leave both screens off: switching off
 * the only screen shown brings up the other one. */
export function nextViews(views, which, compact) {
  const other = which === "phone" ? "sender" : "phone";
  if (!views[which]) return compact ? { [which]: true, [other]: false } : { ...views, [which]: true };
  return views[other] ? { ...views, [which]: false } : { [which]: false, [other]: true };
}

/* a window that became compact shows one screen: the memo, when both were up */
export function fitViews(views, compact) {
  return compact && views.phone && views.sender ? { phone: true, sender: false } : views;
}

export function viewName(views) {
  return views.phone && views.sender ? "both" : views.phone ? "phone" : "sender";
}

export function badgeStep(prev, next) {
  return prev.opened.length !== next.opened.length || prev.asked.length !== next.asked.length || prev.check !== next.check ? 1 : 0;
}

export function mountLayout(content, store) {
  const compact = matchMedia(COMPACT);
  const body = document.body;
  let views = { phone: true, sender: true };
  let count = 0;

  const toggles = {};
  const badge = document.createElement("span");
  badge.className = "badge-plus";
  badge.setAttribute("aria-live", "polite");
  badge.hidden = true;

  for (const which of ["phone", "sender"]) {
    const b = document.getElementById(which === "phone" ? "viewPhone" : "viewSender");
    b.firstElementChild.textContent = which === "phone" ? content.ui.paneYou : content.ui.paneSender;
    b.addEventListener("click", () => apply(nextViews(views, which, compact.matches)));
    toggles[which] = b;
  }
  toggles.sender.append(badge);
  document.getElementById("labelPhone").textContent = content.ui.frameYou;
  document.getElementById("labelSender").textContent = content.ui.frameSender;

  function clearBadge() {
    count = 0;
    badge.textContent = "";
    badge.hidden = true;
  }

  function apply(next) {
    views = fitViews(next, compact.matches);
    body.dataset.view = viewName(views);
    for (const which of ["phone", "sender"]) toggles[which].setAttribute("aria-pressed", String(views[which]));
    /* the store's "pane" is simply which screen the person can see */
    const pane = views.sender ? "sender" : "you";
    if (pane !== store.get().pane) store.emit({ kind: "choice", id: "pane", value: pane });
    if (views.sender) clearBadge();
  }

  compact.addEventListener("change", () => apply(views));
  apply(views);

  let prev = store.get();
  const off = store.subscribe((next) => {
    const step = badgeStep(prev, next);
    prev = next;
    if (views.sender) return;
    if (step === 1) {
      count += 1;
      badge.textContent = "+" + count;
      badge.hidden = false;
    }
  });

  return {
    destroy() {
      off();
    }
  };
}
