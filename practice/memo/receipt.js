/* The receipt: one page of what the reader took from the memo, laid out as
 * plain data so Node can test it, then painted onto a canvas and downloaded.
 * buildReceipt() is pure; every width comes from the measure(text, font) it is
 * given, so the same layout works in a browser and in a test. drawReceipt()
 * and downloadReceipt() are the only parts that touch the document. */

const WIDTH = 1080;
const HEIGHT = 1350;
const BACKGROUND = "#F3EFE6";
const FRAME = { x: 24, y: 24, w: 1032, h: 1302, colour: "#D8D0BE" };

const LEFT = 70;
const TEXT_WIDTH = 940;

const SERIF = "56px 'DM Serif Display', Georgia, serif";
const SANS_LABEL = "600 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
const SANS = "32px system-ui, -apple-system, 'Segoe UI', sans-serif";
const SMALL = "24px system-ui, -apple-system, 'Segoe UI', sans-serif";

const INK = "#16212B";
const LABEL = "#1E6F66";
const SECONDARY = "#3C4A57";

const TITLE_Y = 140;
const TITLE_ADVANCE = 64;
const SUB_GAP = 40;
const SECTION_GAP = 56;
const LABEL_TO_BODY = 56;
const LINE = 44;
const FOOTER_Y = 1290;

const YOU_DOT = { kind: "dot", x: 1010, y: 70, r: 14, colour: "#C8641E" };

/* Greedy wrap: keep adding words while the line still fits. A word that is
 * wider than the whole column sits on a line of its own rather than being
 * split, and an empty string has no lines at all. */
export function wrapText(text, maxWidth, measure) {
  const words = String(text).split(" ").filter((w) => w !== "");
  const out = [];
  let line = "";
  for (const word of words) {
    const next = line === "" ? word : line + " " + word;
    if (line === "" || measure(next) <= maxWidth) {
      line = next;
    } else {
      out.push(line);
      line = word;
    }
  }
  if (line !== "") out.push(line);
  return out;
}

export function buildReceipt(state, content, stats, measure) {
  const receipt = content.receipt;
  const lines = [];
  const at = (text, y, font, colour, x = LEFT) => lines.push({ text, x, y, font, colour });
  const wrap = (text, font) => wrapText(text, TEXT_WIDTH, (t) => measure(t, font));
  const role = content.roles.find((r) => r.id === state.role) || null;

  /* each section is a label, then its body lines; y is a text baseline and
   * returns the baseline of the last body line, so the next gap is measured
   * from the text above it rather than from a fixed grid */
  function section(y, label, bodies) {
    y += SECTION_GAP;
    at(label.toUpperCase(), y, SANS_LABEL, LABEL);
    y += LABEL_TO_BODY;
    for (const body of bodies) {
      at(body.text, y, body.font || SANS, body.colour || INK);
      y += LINE;
    }
    return y - LINE;
  }

  const body = (text, font = SANS, colour = INK) =>
    wrap(text, font).map((t) => ({ text: t, font, colour }));

  let y = TITLE_Y;
  let titleBaseline = TITLE_Y;
  for (const text of wrap(receipt.title, SERIF)) {
    at(text, y, SERIF, INK);
    titleBaseline = y;
    y += TITLE_ADVANCE;
  }
  y = titleBaseline + SUB_GAP;
  at(receipt.sub, y, SMALL, SECONDARY);

  if (role) y = section(y, receipt.sitLabel, body(role.label));

  const checked =
    state.check === null
      ? content.board.readValues.notYet
      : state.check.correct
        ? receipt.right
        : receipt.wrong;
  y = section(y, receipt.checkLabel, body(checked));

  if (role && receipt.remember[role.id]) {
    const three = receipt.remember[role.id].map((text, i) => `${i + 1}. ${text}`);
    y = section(y, receipt.rememberLabel, three.flatMap((text) => body(text)));
  }

  /* the first question the memo itself never answered: that is the one worth
   * keeping on the page */
  const open = state.asked
    .map((id) => content.answers.find((a) => a.id === id))
    .find((a) => a && a.answered === false);
  y = section(y, receipt.openLabel, body(open ? open.q : receipt.openNone));

  /* without a role there is no team to count, so the sender section is left
   * out rather than guessing one */
  const team = role ? content.teams[role.team] : null;
  if (team) {
    const counts = stats.perTeam[role.team] || { n: 0, opened: 0, wrong: 0 };
    const senderLine = receipt.senderLine
      .replace("{opened}", counts.opened)
      .replace("{total}", counts.n)
      .replace("{team}", team.label)
      .replace("{wrong}", counts.wrong);
    y = section(y, receipt.senderLabel, [
      ...body(senderLine),
      ...body(receipt.senderTag, SMALL, SECONDARY)
    ]);
  }

  at(receipt.foot, FOOTER_Y, SMALL, SECONDARY);

  return {
    width: WIDTH,
    height: HEIGHT,
    background: BACKGROUND,
    frame: { ...FRAME },
    lines,
    marks: [{ ...YOU_DOT }]
  };
}

export function drawReceipt(canvas, receipt) {
  canvas.width = receipt.width;
  canvas.height = receipt.height;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = receipt.background;
  ctx.fillRect(0, 0, receipt.width, receipt.height);

  ctx.lineWidth = 2;
  ctx.strokeStyle = receipt.frame.colour;
  ctx.strokeRect(receipt.frame.x, receipt.frame.y, receipt.frame.w, receipt.frame.h);

  ctx.textBaseline = "alphabetic";
  for (const line of receipt.lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.colour;
    ctx.fillText(line.text, line.x, line.y);
  }

  for (const mark of receipt.marks) {
    if (mark.kind !== "dot") continue;
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, mark.r, 0, Math.PI * 2);
    ctx.fillStyle = mark.colour;
    ctx.fill();
  }
}

export function downloadReceipt(canvas, name) {
  canvas.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
