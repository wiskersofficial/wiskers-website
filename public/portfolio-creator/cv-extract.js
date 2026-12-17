/* Reads the TEXT of a visitor's CV in their own browser (PDF or Word). The file itself is not sent anywhere by this step:
   form.js sends only the text, and only when CV reading is switched on. An ES module, loaded when a CV is first added.
   PDF: Mozilla's PDF.js, vendored in vendor/pdfjs/ (nothing is loaded from another website).
   Word (.docx): a .docx is a zip file; we open it with the browser's own DecompressionStream and take the words out of word/document.xml. */
const MAX_CHARS = 14000;      // the server keeps the first 12,000
const MAX_PAGES = 6;
const MAX_XML = 8 * 1024 * 1024;

const clip = (t) => t.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_CHARS);
const isPdf = (b) => b.byteLength > 4 && new TextDecoder().decode(new Uint8Array(b, 0, 4)) === '%PDF';

export async function cvText(file) {
  const buf = await file.arrayBuffer();
  const name = (file.name || '').toLowerCase();
  if (isPdf(buf)) return clip(await pdfText(buf));
  if (/\.docx$/.test(name)) return clip(await docxText(buf));
  return '';
}

// PDF.js hands back little pieces of text with positions. Join the pieces on one line, start a new line when the height changes,
// and put a space between pieces that have a visible gap, so words do not run together.
function linesFrom(items) {
  const lines = [];
  let line = '', lastY = null, lastEnd = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const x = it.transform ? it.transform[4] : 0, y = it.transform ? it.transform[5] : 0;
    if (line && lastY !== null && Math.abs(y - lastY) > 3) { lines.push(line.trim()); line = ''; lastEnd = null; }
    if (line && lastEnd !== null && x - lastEnd > 1.5 && !/\s$/.test(line) && !/^\s/.test(it.str)) line += ' ';
    line += it.str;
    lastY = y; lastEnd = x + (it.width || 0);
    if (it.hasEOL) { lines.push(line.trim()); line = ''; lastY = null; lastEnd = null; }
  }
  if (line.trim()) lines.push(line.trim());
  return lines.filter(Boolean).join('\n');
}

async function pdfText(buf) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true });
  try {
    const doc = await task.promise;
    const out = [];
    for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
      const page = await doc.getPage(p);
      out.push(linesFrom((await page.getTextContent()).items));
    }
    return out.join('\n\n');
  } finally { try { await task.destroy(); } catch { /* nothing left to clean up */ } }
}

// ---- .docx ----
const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
async function docxText(buf) {
  const xml = await unzipEntry(new Uint8Array(buf), 'word/document.xml');
  if (!xml) return '';
  return new TextDecoder().decode(xml)
    .replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|amp|lt|gt|quot|apos);/g, (m, e) => (e[0] === '#' ? String.fromCodePoint(Number(e.slice(1))) : XML_ENTITIES[e]));
}

// Finds one file inside a zip by name. A zip lists its files in a table at the end ("central directory"); each entry says where its data starts.
async function unzipEntry(bytes, wanted) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) return null;
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) return null;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
    if (new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen)) === wanted) {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data;
      if (method !== 8 || typeof DecompressionStream === 'undefined') return null;
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const parts = []; let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > MAX_XML) { reader.cancel(); return null; }   // a zip bomb: refuse rather than fill the visitor's memory
        parts.push(value);
      }
      const all = new Uint8Array(total); let o = 0;
      for (const c of parts) { all.set(c, o); o += c.length; }
      return all;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}
