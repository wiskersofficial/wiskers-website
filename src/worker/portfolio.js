/* Portfolio creator: the API behind wiskers.click/portfolio-creator.
 *
 *   POST   /api/portfolio/start            begin a draft; returns { id, token }
 *   PUT    /api/portfolio/file             upload one file (photo, work image, CV, logo or other file); body is the raw bytes
 *   GET    /api/portfolio/file             the person's own file back (for thumbnails after a reload)
 *   DELETE /api/portfolio/file             remove one of their files
 *   GET    /api/portfolio/files            list the person's files
 *   POST   /api/portfolio/submit           save the answers (can be re-sent: it updates)
 *   GET    /api/portfolio/admin/list       }
 *   GET    /api/portfolio/admin/get        }  wiskers owners only: Authorization: Bearer <PORTFOLIO_ADMIN_KEY>
 *   GET    /api/portfolio/admin/file       }  (a Worker secret; until it is set the admin API answers 503)
 *   POST   /api/portfolio/admin/update     }
 *   DELETE /api/portfolio/admin/delete     }
 *
 * Answers live in D1 (portfolio-intake, Western Europe). File bytes live in KV (PORTFOLIO_FILES), keyed by submission and file id.
 * Personal data kept: what the person typed, their files, name, email, and a short hash of their IP for rate limiting
 * (hash rows are purged after two days). Nothing here calls a language model.
 */
const NOTIFY_TO = 'hello@wiskers.click';
const NOTIFY_FROM = { email: 'portfolio@wiskers.click', name: 'wiskers portfolio creator' };

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILES = { photo: 12, work: 10, cv: 1, file: 10 };
const MAX_SUBMISSION_BYTES = 50 * 1024 * 1024; // all of one person's files together; the free file store holds 1 GB in all
const STALE_DRAFT_DAYS = 14; // a draft never sent is deleted after this long (the page says so)
const PURGE_FILE_BUDGET = 20; // files removed per new start, to stay inside the free plan's 50 outside calls per request
const MIN_ADMIN_KEY = 32;
const MAX_SVG = 2 * 1024 * 1024;
const MAX_ANSWER = 6000;
const MAX_TOTAL = 90000;
const PREF_KEYS = ['style', 'audience', 'noPhoto', 'calm', 'bigText', 'mainPhoto', 'showContact', 'lang'];
const RATE = { start: 12, upload: 80, submit: 12, admin: 30 }; // per IP per hour

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status, error) => json({ ok: false, error }, status);
const now = () => new Date().toISOString();

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomId = (n = 12) => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The three modern Office kinds. `dir` is the folder every file of that kind holds inside its zip.
const OFFICE = {
  docx: { mime: 'wordprocessingml.document', dir: 'word/' },
  pptx: { mime: 'presentationml.presentation', dir: 'ppt/' },
  xlsx: { mime: 'spreadsheetml.sheet', dir: 'xl/' }
};
// A zip lists every file name again in a table at its very end, so reading the last 64 KB is enough to see what is inside.
function looksLikeOffice(buf, dir) {
  const tail = new TextDecoder('latin1').decode(buf.slice(Math.max(0, buf.byteLength - 65536)));
  return tail.includes('[Content_Types].xml') && tail.includes(dir);
}

// What a file really is, from its first bytes (the browser's claimed type is not trusted).
export function sniff(buf, name = '') {
  const ext = (name.split('.').pop() || '').toLowerCase();
  const b = new Uint8Array(buf.slice(0, 16));
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg', group: 'image' };
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return { mime: 'image/png', ext: 'png', group: 'image' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp', group: 'image' };
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(brand)) return { mime: 'image/heic', ext: 'heic', group: 'image' };
  }
  if (ascii(0, 4) === '%PDF') return { mime: 'application/pdf', ext: 'pdf', group: 'doc' };
  if (ascii(0, 4) === 'GIF8') return { mime: 'image/gif', ext: 'gif', group: 'image' };
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    // docx, pptx, xlsx and zip are all zip files. Only a real Office file is accepted: the name must say which kind AND the
    // zip's own file list must hold the folder that kind always has. Every other zip comes back as group 'zip', which no upload takes.
    const office = OFFICE[ext];
    if (office && looksLikeOffice(buf, office.dir)) return { mime: `application/vnd.openxmlformats-officedocument.${office.mime}`, ext, group: 'doc' };
    return { mime: 'application/zip', ext: 'zip', group: 'zip' };
  }
  // Old binary Office files (.doc, .xls, .ppt) can carry macros that run when an owner opens them, so they are refused.
  // To allow them again, return their mime here with group 'doc'.
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return { mime: 'application/x-ole-storage', ext: 'ole', group: 'legacy' };
  // SVG is text. Looks like one if it opens with an XML prolog or <svg.
  const text = new TextDecoder().decode(buf.slice(0, 1024)).replace(/^\uFEFF/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype\s+svg[^>]*>\s*)?<svg[\s>]/i.test(text)) return { mime: 'image/svg+xml', ext: 'svg', group: 'svg' };
  if (['txt', 'md', 'csv', 'rtf', 'json'].includes(ext)) {
    const sample = new Uint8Array(buf.slice(0, 4096));
    if (!sample.includes(0)) { try { new TextDecoder('utf-8', { fatal: true }).decode(sample.length < 4096 ? sample : sample.slice(0, sample.lastIndexOf(10) > 0 ? sample.lastIndexOf(10) : sample.length)); return { mime: 'text/plain', ext, group: 'text' }; } catch { /* not text */ } }
  }
  return null;
}
// What each kind of upload may be. Photos are the raster formats a cut-out can be made from; logos and files may also be SVG.
const RASTER = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
export const ACCEPT = {
  photo: (t) => RASTER.includes(t.mime),
  work: (t) => t.group === 'image' || t.group === 'svg',
  cv: (t) => t.mime === 'application/pdf' || t.ext === 'docx',
  file: (t) => ['image', 'svg', 'doc', 'text'].includes(t.group) // no zips, no old Office files
};
// Said to the visitor when a file is a kind we deliberately refuse.
const REFUSED = {
  zip: 'We cannot take zip files. Please add the files one by one, or put the best ones in a PDF.',
  legacy: 'Old Word, Excel and PowerPoint files (.doc, .xls, .ppt) are not accepted. Please save it as .docx, .xlsx, .pptx or a PDF.'
};
// An SVG can carry scripts. We refuse any that look like they do, and we never serve one in a way that can run (see streamFile).
const SVG_BAD = /<script|<foreignobject|<iframe|<embed|<object|<audio|<video|javascript:|vbscript:|data:text\/html|\son[a-z]+\s*=|<!entity|<!doctype[^>]*\[/i;
export const svgIsSafe = (bytes) => !SVG_BAD.test(new TextDecoder().decode(bytes));

async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  return (await sha256Hex(`wiskers-portfolio:${ip}`)).slice(0, 16);
}
// Count one hit for this IP and kind this hour; false when over the limit.
async function allow(env, request, kind) {
  const ip = await ipHash(request);
  const bucket = new Date().toISOString().slice(0, 13);
  await env.PORTFOLIO_DB.prepare('INSERT INTO hits (ip, bucket, kind, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT(ip, bucket, kind) DO UPDATE SET n = n + 1').bind(ip, bucket, kind).run();
  const row = await env.PORTFOLIO_DB.prepare('SELECT n FROM hits WHERE ip = ?1 AND bucket = ?2 AND kind = ?3').bind(ip, bucket, kind).first();
  if (Math.random() < 0.03) {
    const cutoff = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 13);
    await env.PORTFOLIO_DB.prepare('DELETE FROM hits WHERE bucket < ?1').bind(cutoff).run();
  }
  return (row?.n ?? 1) <= RATE[kind];
}

async function owner(env, url, request) {
  const id = url.searchParams.get('id') || '';
  const token = request.headers.get('X-Portfolio-Token') || url.searchParams.get('t') || '';
  if (!/^[\w-]{8,40}$/.test(id) || !token) return null;
  const row = await env.PORTFOLIO_DB.prepare('SELECT * FROM submissions WHERE id = ?1').bind(id).first();
  if (!row) return null;
  return safeEqual(await sha256Hex(token), row.token_hash) ? row : null;
}

function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  return !origin || new URL(origin).host === url.host;
}

async function start(request, env) {
  if (!(await allow(env, request, 'start'))) return fail(429, 'slow down');
  const id = randomId(9), token = randomId(24), t = now();
  await env.PORTFOLIO_DB.prepare('INSERT INTO submissions (id, token_hash, created_at, updated_at, status, user_agent) VALUES (?1, ?2, ?3, ?3, ?4, ?5)')
    .bind(id, await sha256Hex(token), t, 'draft', (request.headers.get('User-Agent') || '').slice(0, 200)).run();
  try { await purgeStaleDrafts(env); } catch (error) { console.error('portfolio purge failed', error?.message); } // housekeeping never blocks a visitor
  return json({ ok: true, id, token });
}

// Drafts nobody ever sent (status 'draft') are deleted after STALE_DRAFT_DAYS, with their files, so abandoned uploads do not fill the
// free 1 GB of file storage. Sent forms (any other status) are never touched here. It runs a little on each new start, no schedule needed.
// The free plan allows 50 outside calls per request, so each run deletes at most PURGE_FILE_BUDGET files and carries on next time.
async function purgeStaleDrafts(env) {
  const cutoff = new Date(Date.now() - STALE_DRAFT_DAYS * 86400000).toISOString();
  const { results } = await env.PORTFOLIO_DB.prepare("SELECT id FROM submissions WHERE status = 'draft' AND updated_at < ?1 ORDER BY updated_at LIMIT 3").bind(cutoff).all();
  let budget = PURGE_FILE_BUDGET;
  for (const { id } of results) {
    if (budget <= 0) break;
    const files = await listFiles(env, id);
    const now_ = files.slice(0, budget);
    for (const f of now_) await removeFile(env, id, f.id);
    budget -= now_.length;
    // Remove the draft itself only once every one of its files is gone.
    if (now_.length === files.length) await env.PORTFOLIO_DB.prepare("DELETE FROM submissions WHERE id = ?1 AND status = 'draft'").bind(id).run();
  }
}

async function upload(request, env, url) {
  const sub = await owner(env, url, request);
  if (!sub) return fail(403, 'unknown draft');
  if (sub.status !== 'draft' && sub.status !== 'new') return fail(409, 'locked');
  const kind = url.searchParams.get('kind') || '';
  if (!ACCEPT[kind]) return fail(400, 'bad kind');
  if (!(await allow(env, request, 'upload'))) return fail(429, 'slow down');
  // The size must be declared up front, so an oversized body is turned away before any of it is read into memory.
  const declared = Number(request.headers.get('Content-Length'));
  if (!Number.isFinite(declared) || declared <= 0) return fail(411, 'length required');
  if (declared > MAX_BYTES) return fail(413, 'file too big');
  const count = await env.PORTFOLIO_DB.prepare('SELECT COUNT(*) AS n FROM files WHERE submission_id = ?1 AND kind = ?2').bind(sub.id, kind).first();
  if ((count?.n ?? 0) >= MAX_FILES[kind]) return fail(409, 'too many files');
  const used = await env.PORTFOLIO_DB.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE submission_id = ?1').bind(sub.id).first();
  if ((used?.n ?? 0) + declared > MAX_SUBMISSION_BYTES) return fail(413, `That is more than one page can hold (${MAX_SUBMISSION_BYTES / 1048576} MB in all). Please remove a file first.`);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX_BYTES) return fail(413, 'file too big');
  const rawName = (url.searchParams.get('name') || '').replace(/[^\w.\- ]+/g, '').slice(0, 80);
  const type = sniff(bytes, rawName);
  if (type && REFUSED[type.group]) return fail(415, REFUSED[type.group]);
  if (!type || !ACCEPT[kind](type)) return fail(415, 'That kind of file is not accepted here.');
  if (type.group === 'svg') {
    if (bytes.byteLength > MAX_SVG) return fail(413, 'That SVG is too big. Please export a smaller one.');
    if (!svgIsSafe(bytes)) return fail(415, 'That SVG contains scripts or embedded content, so we cannot accept it. Please export a plain SVG, or send a PNG.');
  }
  const fid = randomId(9);
  const name = rawName || `${kind}.${type.ext}`;
  const q = (url.searchParams.get('q') || '').replace(/[^\w-]/g, '').slice(0, 40) || null;
  await env.PORTFOLIO_FILES.put(`f:${sub.id}:${fid}`, bytes, { metadata: { mime: type.mime, name } });
  await env.PORTFOLIO_DB.prepare('INSERT INTO files (id, submission_id, kind, q, name, mime, size, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
    .bind(fid, sub.id, kind, q, name, type.mime, bytes.byteLength, now()).run();
  await env.PORTFOLIO_DB.prepare('UPDATE submissions SET updated_at = ?1 WHERE id = ?2').bind(now(), sub.id).run();
  return json({ ok: true, file: { id: fid, kind, q, name, mime: type.mime, size: bytes.byteLength } });
}

async function listFiles(env, submissionId) {
  const { results } = await env.PORTFOLIO_DB.prepare('SELECT id, kind, q, name, mime, size, created_at FROM files WHERE submission_id = ?1 ORDER BY created_at').bind(submissionId).all();
  return results;
}
async function streamFile(env, submissionId, fileId) {
  const row = await env.PORTFOLIO_DB.prepare('SELECT mime, name FROM files WHERE id = ?1 AND submission_id = ?2').bind(fileId, submissionId).first();
  if (!row) return fail(404, 'no such file');
  const obj = await env.PORTFOLIO_FILES.get(`f:${submissionId}:${fileId}`, 'stream');
  if (!obj) return fail(404, 'file bytes missing');
  // Only plain pictures may open in the browser. Everything else (SVG, PDF, Office files, zips) is a download, and
  // every file response is sandboxed, so an SVG that slipped past the check still cannot run script on wiskers.click.
  const inline = /^image\/(jpeg|png|webp|gif|heic)/.test(row.mime);
  return new Response(obj, { headers: { 'Content-Type': row.mime, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${row.name}"`, 'Content-Security-Policy': "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'", 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
async function removeFile(env, submissionId, fileId) {
  await env.PORTFOLIO_FILES.delete(`f:${submissionId}:${fileId}`);
  await env.PORTFOLIO_DB.prepare('DELETE FROM files WHERE id = ?1 AND submission_id = ?2').bind(fileId, submissionId).run();
}

const clean = (value, max) => String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);

async function submit(request, env, url) {
  let body;
  try { body = await request.json(); } catch { return fail(400, 'bad request'); }
  // A hidden field that people never see. A bot fills it in, so pretend it worked.
  if (clean(body.website, 50)) return json({ ok: true });
  const fakeUrl = new URL(url);
  fakeUrl.searchParams.set('id', clean(body.id, 40));
  const sub = await owner(env, fakeUrl, new Request(url, { headers: { 'X-Portfolio-Token': clean(body.token, 80) } }));
  if (!sub) return fail(403, 'unknown draft');
  if (!(await allow(env, request, 'submit'))) return fail(429, 'slow down');

  const name = clean(body.name, 80), fullName = clean(body.fullName, 120), email = clean(body.email, 160);
  if (!name) return fail(400, 'Please tell us what to call you.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(400, 'Please give us an email address so we can send you your page.');
  if (body.consent !== true) return fail(400, 'Please tick the box to say you are happy for us to use your answers.');

  const answers = {};
  let total = 0;
  for (const [key, value] of Object.entries(body.answers && typeof body.answers === 'object' ? body.answers : {})) {
    if (!/^[\w-]{1,40}$/.test(key)) continue;
    const text = clean(value, MAX_ANSWER);
    if (!text) continue;
    total += text.length;
    if (total > MAX_TOTAL) return fail(413, 'That is a lot of text. Please trim a little.');
    answers[key] = text;
  }
  const prefs = {};
  const raw = body.prefs && typeof body.prefs === 'object' ? body.prefs : {};
  for (const key of PREF_KEYS) {
    if (!(key in raw)) continue;
    const v = raw[key];
    prefs[key] = Array.isArray(v) ? v.slice(0, 12).map((x) => clean(x, 60)) : typeof v === 'boolean' ? v : clean(v, 120);
  }
  const t = now(), wasNew = sub.status === 'new';
  await env.PORTFOLIO_DB.prepare('UPDATE submissions SET name = ?1, full_name = ?2, email = ?3, answers = ?4, prefs = ?5, status = ?6, submitted_at = COALESCE(submitted_at, ?7), updated_at = ?7, consent_at = COALESCE(consent_at, ?7) WHERE id = ?8')
    .bind(name, fullName, email, JSON.stringify(answers), JSON.stringify(prefs), wasNew ? 'new' : 'new', t, sub.id).run();

  if (!wasNew && env.EMAIL) {
    const files = await listFiles(env, sub.id);
    const photos = files.filter((f) => f.kind === 'photo').length;
    try {
      await env.EMAIL.send({
        to: NOTIFY_TO,
        from: NOTIFY_FROM,
        subject: `New portfolio form: ${name.replace(/[\r\n]+/g, ' ').slice(0, 60)}`,
        text: `${name}${fullName ? ` (${fullName})` : ''} <${email}> filled in the portfolio creator.\n\n${Object.keys(answers).length} answers, ${photos} photos, ${files.filter((f) => f.kind === 'cv').length} CV, ${files.filter((f) => f.kind === 'file').length} other files.\n\nRead it at https://wiskers.click/portfolio-creator/admin/ (submission ${sub.id}).\n`
      });
    } catch (error) {
      console.error('portfolio notify failed', error?.code, error?.message);
    }
  }
  return json({ ok: true });
}

// ---- admin (wiskers owners) ----
async function adminGate(request, env) {
  const key = env.PORTFOLIO_ADMIN_KEY;
  if (!key) return fail(503, 'The admin key has not been set yet (wrangler secret put PORTFOLIO_ADMIN_KEY).');
  // A short key can be guessed. This only warns (in the Worker logs) so it cannot lock the owners out; rotate to 32+ random characters (see SECURITY.md).
  if (key.length < MIN_ADMIN_KEY) console.warn('portfolio admin key is shorter than', MIN_ADMIN_KEY, 'characters: rotate it');
  if (!(await allow(env, request, 'admin'))) return fail(429, 'slow down');
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!given || !safeEqual(await sha256Hex(given), await sha256Hex(key))) return fail(401, 'wrong key');
  return null;
}

async function admin(request, env, url, action) {
  const denied = await adminGate(request, env);
  if (denied) return denied;
  const id = url.searchParams.get('id') || '';
  if (action === 'list') {
    const { results } = await env.PORTFOLIO_DB.prepare(
      `SELECT s.id, s.status, s.name, s.full_name, s.email, s.created_at, s.submitted_at,
        (SELECT COUNT(*) FROM files f WHERE f.submission_id = s.id AND f.kind = 'photo') AS photos,
        (SELECT COUNT(*) FROM files f WHERE f.submission_id = s.id AND f.kind = 'cv') AS cvs,
        s.answers
       FROM submissions s ORDER BY s.created_at DESC LIMIT 300`).all();
    return json({ ok: true, items: results.map(({ answers, ...r }) => ({ ...r, answerCount: answers ? Object.keys(JSON.parse(answers)).length : 0 })) });
  }
  if (!/^[\w-]{8,40}$/.test(id)) return fail(400, 'bad id');
  const row = await env.PORTFOLIO_DB.prepare('SELECT id, status, name, full_name, email, answers, prefs, created_at, submitted_at, consent_at, notes FROM submissions WHERE id = ?1').bind(id).first();
  if (!row) return fail(404, 'no such submission');
  if (action === 'get') {
    return json({ ok: true, submission: { ...row, answers: JSON.parse(row.answers || '{}'), prefs: JSON.parse(row.prefs || '{}') }, files: await listFiles(env, id) });
  }
  if (action === 'file') return streamFile(env, id, url.searchParams.get('f') || '');
  if (action === 'update' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const status = ['draft', 'new', 'reviewing', 'built', 'sent', 'archived'].includes(body.status) ? body.status : row.status;
    await env.PORTFOLIO_DB.prepare('UPDATE submissions SET status = ?1, notes = ?2, updated_at = ?3 WHERE id = ?4').bind(status, clean(body.notes, 4000), now(), id).run();
    return json({ ok: true });
  }
  if (action === 'delete' && request.method === 'DELETE') {
    for (const f of await listFiles(env, id)) await removeFile(env, id, f.id);
    await env.PORTFOLIO_DB.prepare('DELETE FROM submissions WHERE id = ?1').bind(id).run();
    return json({ ok: true });
  }
  return fail(404, 'unknown action');
}

export async function handlePortfolio(request, env, url) {
  if (!env.PORTFOLIO_DB || !env.PORTFOLIO_FILES) return fail(503, 'not configured');
  const route = url.pathname.replace(/^\/api\/portfolio\/?/, '');
  const method = request.method;
  try {
    if (route.startsWith('admin/')) return await admin(request, env, url, route.slice(6));
    if (method !== 'GET' && !sameOrigin(request, url)) return fail(403, 'forbidden');
    if (route === 'start' && method === 'POST') return await start(request, env);
    if (route === 'submit' && method === 'POST') return await submit(request, env, url);
    if (route === 'file' && method === 'PUT') return await upload(request, env, url);
    if (route === 'file' || route === 'files') {
      const sub = await owner(env, url, request);
      if (!sub) return fail(403, 'unknown draft');
      if (route === 'files' && method === 'GET') return json({ ok: true, files: await listFiles(env, sub.id) });
      if (route === 'file' && method === 'GET') return await streamFile(env, sub.id, url.searchParams.get('f') || '');
      if (route === 'file' && method === 'DELETE') { await removeFile(env, sub.id, url.searchParams.get('f') || ''); return json({ ok: true }); }
    }
    return fail(404, 'not found');
  } catch (error) {
    console.error('portfolio api error', route, error?.message);
    return fail(500, 'something went wrong');
  }
}
