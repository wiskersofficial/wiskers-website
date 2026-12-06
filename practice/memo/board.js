/* The sender's four numbers: two of them move because of what the reader just
 * did on this page. computeBoard() is pure data, so Node can test it;
 * mountBoard() is the DOM and takes every word from the content. prev is the
 * board drawn last time, so a tile can say what changed. */

const TILE_IDS = ["opened", "parts", "questions", "read"];

/* the ids the memo itself never answers: asked questions that land here are
 * the sender's real signal */
function unanswered(content) {
  return new Set(content.answers.filter((a) => a.answered === false).map((a) => a.id));
}

export function computeBoard(state, stats, content, prev = null) {
  const gaps = unanswered(content);
  const tiles = TILE_IDS.map((id, i) => {
    let value;
    if (id === "opened") value = Math.round((100 * stats.opened) / stats.total) + "%";
    else if (id === "parts") value = state.opened.length + " of " + content.blocks.length;
    else if (id === "questions") value = String(state.asked.filter((a) => gaps.has(a)).length);
    else value = state.check === null ? content.board.readValues.notYet : state.check.correct ? content.board.readValues.yes : content.board.readValues.no;
    return {
      id,
      label: content.board.tiles[id],
      value,
      source: id === "opened" ? "invented" : "you",
      changed: prev !== null && prev.tiles[i] !== undefined && prev.tiles[i].value !== value
    };
  });

  const k = state.step === 5 ? 5 : state.check !== null ? 4 : state.asked.length > 0 ? 3 : state.opened.length >= 3 ? 2 : state.opened.length >= 1 ? 1 : 0;
  return { headline: content.board.headlines[k], tiles };
}

export function mountBoard(root, store, getStats, content, hooks = {}) {
  const wrap = document.createElement("div");
  wrap.id = "boardTiles";
  const shown = new Map();
  for (const id of TILE_IDS) {
    const el = document.createElement("div");
    el.className = "tile";
    el.dataset.id = id;
    const label = document.createElement("span");
    label.className = "tile-label";
    label.textContent = content.board.tiles[id];
    const value = document.createElement("span");
    value.className = "tile-value";
    const tag = document.createElement("span");
    tag.className = "tag";
    el.append(label, value, tag);
    wrap.append(el);
    shown.set(id, { el, value, tag });
  }
  root.prepend(wrap);

  const headline = document.createElement("p");
  headline.id = "boardHeadline";
  headline.className = "board-headline";
  const title = root.querySelector("h2");
  if (title) title.after(headline);
  else root.append(headline);

  const timers = new Map();

  function draw(board) {
    headline.textContent = board.headline;
    for (const tile of board.tiles) {
      const parts = shown.get(tile.id);
      if (!parts) continue;
      parts.value.textContent = tile.value;
      parts.el.dataset.source = tile.source;
      parts.tag.textContent = tile.source === "you" ? content.board.fromYou : content.board.invented;
      if (!tile.changed) continue;
      /* two changes inside one 600 ms window restart the flash instead of stacking */
      clearTimeout(timers.get(tile.id));
      parts.el.classList.remove("tick");
      void parts.el.offsetWidth;
      parts.el.classList.add("tick");
      timers.set(tile.id, setTimeout(() => {
        parts.el.classList.remove("tick");
        timers.delete(tile.id);
      }, 600));
    }
  }

  let prev = null;
  const render = () => {
    const board = computeBoard(store.get(), getStats(), content, prev);
    draw(board);
    prev = board;
    if (board.tiles.some((t) => t.changed) && hooks.onChange) hooks.onChange(board);
  };

  render();
  const off = store.subscribe(render);

  return {
    destroy() {
      off();
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      wrap.remove();
      headline.remove();
    }
  };
}
