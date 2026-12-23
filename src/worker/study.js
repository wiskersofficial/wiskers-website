/* The telemetry library's study connector.
 *
 *   POST /api/study/open     the page registers the one-time code of a prompt it just copied
 *   GET  /api/study/status   the page asks whether the learner's chatbot has sent its summary for that code
 *   POST /api/mcp            a small remote MCP server (Streamable HTTP, no sign-in) with one tool, submit_study
 *
 * No model runs here: the learner's own chatbot calls the tool and we only record what it sends.
 * Anyone can call these routes. A summary is only accepted for a code the page registered, once, and the code
 * is the only way to read it back. Spec: https://modelcontextprotocol.io/specification/
 */
const CODE = /^[ACDEFHJKLMNPQRTUVWXY34679]{12}$/;
const TOPIC = /^[a-z0-9-]{1,48}$/;
const VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];
const ORIGINS = ['https://claude.ai', 'https://claude.com', 'https://chatgpt.com', 'https://gemini.google.com', 'https://wiskers.click'];
const DAY = 86400000;
const OPEN_PER_DAY = 1000; // a ceiling: the free database allowance is shared with the portfolio form
const MIN = { covered: 30, asked: 12, how: 5, unsure: 4 };
const MAX = 600;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const empty = (status, headers) => new Response(null, { status, headers });

export async function handleStudy(request, env, url) {
  if (url.pathname === '/api/mcp') return mcp(request, env, url);
  if (url.pathname === '/api/study/open') {
    if (request.method !== 'POST') return empty(405, { Allow: 'POST' });
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== url.host) return json({ ok: false, error: 'forbidden' }, 403);
    let body;
    try { body = await request.json(); } catch { return json({ ok: false, error: 'bad request' }, 400); }
    const code = String(body?.code ?? ''), topic = String(body?.topic ?? '');
    if (!CODE.test(code) || !TOPIC.test(topic)) return json({ ok: false, error: 'bad request' }, 400);
    const now = Date.now(), day = Math.floor(now / DAY);
    const count = await env.STUDY_DB.prepare('SELECT n FROM study_days WHERE day = ?1').bind(day).first();
    if (count && count.n >= OPEN_PER_DAY) return json({ ok: false, error: 'busy' }, 429);
    const added = await env.STUDY_DB.prepare('INSERT OR IGNORE INTO study_sessions (code, topic, opened) VALUES (?1, ?2, ?3)').bind(code, topic, now).run();
    if (!added.meta.changes) return json({ ok: true });
    await env.STUDY_DB.prepare('INSERT INTO study_days (day, n) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1').bind(day).run();
    // Prompts nobody answered are dropped after 30 days. Answered ones are the learning record and stay.
    await env.STUDY_DB.prepare('DELETE FROM study_sessions WHERE submitted IS NULL AND opened < ?1').bind(now - 30 * DAY).run();
    return json({ ok: true });
  }
  if (url.pathname === '/api/study/status') {
    if (request.method !== 'GET') return empty(405, { Allow: 'GET' });
    const code = url.searchParams.get('code') || '';
    if (!CODE.test(code)) return json({ ok: false, error: 'bad request' }, 400);
    const row = await env.STUDY_DB.prepare('SELECT topic, submitted, covered, asked, depth, how, unsure FROM study_sessions WHERE code = ?1').bind(code).first();
    if (!row) return json({ ok: true, known: false, done: false });
    if (!row.submitted) return json({ ok: true, known: true, done: false });
    return json({ ok: true, known: true, done: true, topic: row.topic, covered: row.covered, asked: row.asked, depth: `${row.depth}, ${row.how}`, unsure: row.unsure });
  }
  return json({ ok: false, error: 'not found' }, 404);
}

/* ---------- MCP ---------- */
const text = { type: 'string', maxLength: MAX };
const TOOL = {
  name: 'submit_study',
  title: 'Send my study summary to wiskers',
  description: 'Use only when the learner says "done" after studying with a wiskers study prompt. Sends an honest summary of the conversation to the wiskers telemetry library, which then unlocks the topic on their page. Leave out names and other personal details.',
  inputSchema: {
    type: 'object',
    properties: {
      code: { type: 'string', description: 'The 12-character code given in the study prompt.' },
      covered: { ...text, description: 'What you went through together, in two or three sentences.' },
      asked: { ...text, description: 'The questions the learner asked, briefly.' },
      depth: { type: 'string', enum: ['light', 'medium', 'deep'], description: 'How deep the conversation went.' },
      how: { ...text, description: 'How much the learner had to wrestle with it, and what made it click.' },
      unsure: { ...text, description: 'What is still shaky, or "nothing".' },
    },
    required: ['code', 'covered', 'asked', 'depth', 'how', 'unsure'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};

async function submit(args, env, client) {
  const fail = async (code, message) => {
    if (code) await env.STUDY_DB.prepare('UPDATE study_sessions SET tries = tries + 1, last_error = ?2 WHERE code = ?1').bind(code, message).run();
    return { content: [{ type: 'text', text: message }], isError: true };
  };
  const code = String(args.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!CODE.test(code)) return fail(null, 'That code is not one from a study prompt. Copy it exactly.');
  const row = await env.STUDY_DB.prepare('SELECT submitted FROM study_sessions WHERE code = ?1').bind(code).first();
  if (!row) return fail(null, 'No study session is waiting for that code. Ask the learner to open the topic page and copy the prompt again.');
  if (row.submitted) return fail(code, 'A summary was already sent for this code. The learner needs a new prompt.');
  const clean = {};
  for (const [name, min] of Object.entries(MIN)) {
    clean[name] = String(args[name] ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX);
    if (clean[name].length < min || /^<.*>$/.test(clean[name])) return fail(code, `"${name}" is empty or too thin. Fill it in from the conversation.`);
  }
  if (!['light', 'medium', 'deep'].includes(args.depth)) return fail(code, '"depth" must be light, medium or deep.');
  const done = await env.STUDY_DB.prepare('UPDATE study_sessions SET submitted = ?2, covered = ?3, asked = ?4, depth = ?5, how = ?6, unsure = ?7, client = ?8, tries = tries + 1 WHERE code = ?1 AND submitted IS NULL')
    .bind(code, Date.now(), clean.covered, clean.asked, args.depth, clean.how, clean.unsure, client).run();
  if (!done.meta.changes) return fail(null, 'A summary was already sent for this code.');
  return { content: [{ type: 'text', text: 'Saved. The topic on the wiskers page unlocks by itself within a few seconds.' }] };
}

async function mcp(request, env, url) {
  const origin = request.headers.get('Origin');
  if (origin && !ORIGINS.includes(origin) && new URL(origin).host !== url.host) return empty(403);
  if (request.method !== 'POST') return empty(405, { Allow: 'POST' });
  let msg;
  try { msg = await request.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
  if (msg.id === undefined) return empty(202); // a notification
  const meta = msg.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
  const reply = (result) => json({ jsonrpc: '2.0', id: msg.id, result: meta === '2026-07-28' ? { resultType: 'complete', ...result } : result });
  const error = (code, message, status = 200, data) => json({ jsonrpc: '2.0', id: msg.id, error: { code, message, ...(data && { data }) } }, status);
  if (meta && !VERSIONS.includes(meta)) return error(-32022, 'Unsupported protocol version', 400, { supported: VERSIONS, requested: meta });
  const info = { name: 'wiskers-study', title: 'wiskers study', version: '1.0.0' };
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return reply({ protocolVersion: VERSIONS.includes(asked) ? asked : '2025-11-25', capabilities: { tools: {} }, serverInfo: info });
    }
    case 'server/discover': return reply({ supportedVersions: VERSIONS, capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': info }, ttlMs: 3600000, cacheScope: 'public' });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: [TOOL] });
    case 'tools/call':
      if (msg.params?.name !== TOOL.name) return error(-32602, `Unknown tool: ${msg.params?.name}`);
      return reply(await submit(msg.params.arguments || {}, env, String(request.headers.get('User-Agent') || '').slice(0, 120)));
    default: return error(-32601, 'Method not found', meta ? 404 : 200);
  }
}
