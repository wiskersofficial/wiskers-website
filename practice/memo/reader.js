/* The reader pane: the memo as paper, ordered for whoever is reading it.
 * orderBlocks() is pure data, so Node can test it; mountReader() is the DOM and
 * takes every word from the content and every look from the stylesheet. */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* the rule from the packet, in one place: a block is yours when it is written
 * for you (or for everyone) and it is not a managers-only part you cannot use */
function isMine(block, role, manager) {
  return (block.audience.includes("everyone") || (role && block.audience.includes(role))) && (!block.manager || manager);
}

export function orderBlocks(blocks, role, manager, opened) {
  const mine = blocks.filter((b) => isMine(b, role, manager));
  const other = blocks.filter((b) => !isMine(b, role, manager));
  return [...mine, ...other].map((b) => b.id);
}

export function mountReader(root, store, content, hooks = {}) {
  let lit = null; // the one open block, kept across re-renders
  const everOpened = new Set(); // hooks.onOpen fires the first time a block opens
  let role = store.get().role;
  let manager = store.get().manager;
  let emailView = store.get().emailView;

  const row = document.createElement("div");
  row.id = "emailToggleRow";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.id = "emailToggle";
  const hint = document.createElement("p");
  hint.className = "fine";
  hint.textContent = content.ui.emailHint;
  row.append(toggle, hint);

  const paper = document.createElement("div");
  paper.id = "paper";

  const fold = document.createElement("details");
  fold.id = "foldBox";
  fold.className = "fold";
  const summary = document.createElement("summary");
  summary.textContent = content.ui.fold;
  const foldHint = document.createElement("p");
  foldHint.className = "fine";
  foldHint.textContent = content.ui.foldHint;
  fold.append(summary, foldHint);

  const mail = document.createElement("div");
  mail.id = "emailWall";
  mail.className = "email";
  mail.innerHTML = `<div class="hd">From: Leadership<br>To: Everyone<br>Subject: ${esc(content.title)}</div>${esc(content.memo)}`;
  const mailFine = document.createElement("p");
  mailFine.className = "fine";
  mailFine.style.marginTop = "10px";
  mailFine.textContent = "This is how it would arrive: one block, the same for everyone, and no way for the sender to know what you read.";

  const fragment = document.createDocumentFragment();
  fragment.append(row, paper, fold, mail, mailFine);
  const title = root.querySelector(".memo-title");
  if (title) title.after(fragment);
  else root.append(fragment);

  function paragraph(text) {
    const p = document.createElement("p");
    p.textContent = text;
    return p;
  }

  function bodyOf(block) {
    if (block.id === "me") {
      const text = (block.byRole || {})[role];
      return text ? [paragraph(text)] : [];
    }
    if (block.list) {
      const ul = document.createElement("ul");
      ul.className = "when";
      block.list.forEach((r, i) => {
        const li = document.createElement("li");
        li.dataset.stop = String(i);
        const when = document.createElement("b");
        when.textContent = r[0];
        const what = document.createElement("span");
        what.textContent = r[1];
        li.append(when, what);
        li.addEventListener("click", () => hooks.onStop && hooks.onStop(i));
        ul.append(li);
      });
      return [ul];
    }
    const parts = block.body ? [paragraph(block.body)] : [];
    if (block.id === "next") {
      const fine = document.createElement("p");
      fine.className = "fine";
      fine.textContent = "Still wondering about something the memo did not cover? Optional. It stays on this page.";
      const ta = document.createElement("textarea");
      ta.id = "wonder";
      ta.placeholder = "I still wonder...";
      ta.maxLength = 300;
      parts.push(fine, ta);
    }
    return parts;
  }

  function article(block, typed) {
    const el = document.createElement("article");
    el.className = "block";
    el.dataset.id = block.id;
    const head = document.createElement("button");
    head.type = "button";
    head.className = "block-head wk-title";
    head.setAttribute("aria-expanded", "false");
    window.wkTitle(head, block.title);
    const body = document.createElement("div");
    body.className = "block-body";
    const inner = document.createElement("div");
    inner.className = "block-in";
    inner.append(...bodyOf(block));
    body.append(inner);
    const ta = inner.querySelector("#wonder");
    if (ta) ta.value = typed;
    head.addEventListener("click", () => open(el.dataset.id));
    el.append(head, body);
    return el;
  }

  /* one block at a time: the class on the article, the attribute on its head */
  function light() {
    for (const el of root.querySelectorAll(".block")) {
      const on = el.dataset.id === lit;
      el.classList.toggle("lit", on);
      el.querySelector(".block-head").setAttribute("aria-expanded", String(on));
    }
  }

  function open(id) {
    /* the block lit on arrival has not been read yet: the first click counts it, it does not close it */
    lit = lit === id && everOpened.has(id) ? null : id;
    light();
    if (lit && !everOpened.has(lit)) {
      everOpened.add(lit);
      if (hooks.onOpen) hooks.onOpen(lit);
    }
  }

  function syncEmail() {
    emailView = store.get().emailView;
    toggle.textContent = emailView ? content.ui.emailOff : content.ui.emailOn;
    toggle.setAttribute("aria-pressed", String(emailView));
    paper.hidden = emailView;
    fold.hidden = emailView;
    mail.hidden = !emailView;
    mailFine.hidden = !emailView;
  }

  function render() {
    role = store.get().role;
    manager = store.get().manager;
    const foldWasOpen = fold.open;
    /* what the reader typed in the sign-off box survives a re-render */
    const held = root.querySelector("#wonder");
    const typed = held ? held.value : "";
    paper.textContent = "";
    fold.querySelectorAll(".block").forEach((b) => b.remove());
    const byId = new Map(content.blocks.map((b) => [b.id, b]));
    for (const id of orderBlocks(content.blocks, role, manager, [])) {
      const el = article(byId.get(id), typed);
      (isMine(byId.get(id), role, manager) ? paper : fold).append(el);
    }
    if (!lit) lit = paper.firstElementChild ? paper.firstElementChild.dataset.id : null;
    fold.open = foldWasOpen;
    light();
    syncEmail();
  }

  toggle.addEventListener("click", () => {
    store.emit({ kind: "beat", id: "email", value: store.get().emailView ? "off" : "on" });
  });

  const unsubscribe = store.subscribe((state) => {
    if (state.emailView !== emailView) syncEmail();
    if (state.role !== role || state.manager !== manager) render();
  });

  render();

  return {
    destroy() {
      unsubscribe();
      row.remove();
      paper.remove();
      fold.remove();
      mail.remove();
      mailFine.remove();
    }
  };
}
