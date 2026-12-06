/* The phone's two panes: which one the scroll position has reached, whether the
 * sender's tab has earned a count, and the tab bar itself. paneFromScroll() and
 * badgeStep() are pure data, so Node can test them; mountLayout() is the DOM and
 * takes every word from content.ui. Above 900 px the panes sit side by side and
 * nothing here is shown or scrolls. */

const PHONE = "(max-width: 899.98px)";
/* the pause that stands in for "scrollend" where the browser has none */
const SETTLE_MS = 120;

export function paneFromScroll(scrollLeft, width) {
  return scrollLeft < width / 2 ? "you" : "sender";
}

export function badgeStep(prev, next) {
  return prev.opened.length !== next.opened.length || prev.asked.length !== next.asked.length || prev.check !== next.check ? 1 : 0;
}

export function mountLayout(app, store, content) {
  const phone = matchMedia(PHONE);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const bar = document.createElement("div");
  bar.id = "paneTabs";
  bar.setAttribute("role", "tablist");
  const ink = document.createElement("span");
  ink.className = "tab-ink";
  ink.setAttribute("aria-hidden", "true");
  bar.append(ink);

  function tab(pane, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "tab-" + pane;
    b.setAttribute("role", "tab");
    b.dataset.pane = pane;
    const text = document.createElement("span");
    text.textContent = label;
    b.append(text);
    b.addEventListener("click", () => {
      goTo(pane);
      store.emit({ kind: "choice", id: "pane", value: pane });
    });
    bar.append(b);
    return b;
  }

  const tabs = { you: tab("you", content.ui.paneYou), sender: tab("sender", content.ui.paneSender) };
  /* the count on the sender's tab: what you did while you were reading */
  const badge = document.createElement("span");
  badge.className = "badge-plus";
  badge.setAttribute("aria-live", "polite");
  badge.hidden = true;
  tabs.sender.append(badge);
  document.body.prepend(bar);

  let count = 0;

  function clearBadge() {
    count = 0;
    badge.textContent = "";
    badge.hidden = true;
  }

  function syncPane(pane) {
    tabs.you.setAttribute("aria-selected", String(pane === "you"));
    tabs.sender.setAttribute("aria-selected", String(pane === "sender"));
    ink.style.transform = "translateX(" + (pane === "sender" ? 100 : 0) + "%)";
  }

  function goTo(pane) {
    app.scrollTo({ left: pane === "sender" ? app.clientWidth : 0, behavior: calm.matches ? "auto" : "smooth" });
  }

  /* a swipe has come to rest: the pane at the left edge is the one being read */
  function readPane() {
    const pane = paneFromScroll(app.scrollLeft, app.clientWidth);
    if (pane !== store.get().pane) store.emit({ kind: "choice", id: "pane", value: pane });
  }

  let settle = 0;
  const hasEnd = "onscrollend" in window;
  function onScroll() {
    clearTimeout(settle);
    settle = setTimeout(readPane, SETTLE_MS);
  }
  function attach() {
    if (hasEnd) app.addEventListener("scrollend", readPane);
    else app.addEventListener("scroll", onScroll);
  }
  function detach() {
    app.removeEventListener("scrollend", readPane);
    app.removeEventListener("scroll", onScroll);
    clearTimeout(settle);
  }
  const tune = () => (phone.matches ? attach() : detach());
  phone.addEventListener("change", tune);
  tune();

  let prev = store.get();
  syncPane(prev.pane);
  const off = store.subscribe((next) => {
    const step = badgeStep(prev, next);
    prev = next;
    syncPane(next.pane);
    if (next.pane === "sender") clearBadge();
    else if (step === 1) {
      count += 1;
      badge.textContent = "+" + count;
      badge.hidden = false;
    }
  });

  return {
    destroy() {
      off();
      phone.removeEventListener("change", tune);
      detach();
      bar.remove();
    }
  };
}
