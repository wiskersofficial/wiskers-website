/* Portfolio creator form. Plain JS, no libraries. Talks to /api/portfolio/* (src/worker/portfolio.js).
   Stage 1 is five screens: who you are, your stuff, (what we found in your CV), the style, send. Stage 2 is five optional "rounds" of
   questions after sending. Everything is optional except a name, an email and the consent box. Answers autosave on this device,
   and on our side once the form has been sent. */
(() => {
  'use strict';
  const API = '/api/portfolio', KEY = 'wiskers-portfolio-draft-v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------- state (saved on this device) ----------
  const blank = () => ({
    id: null, token: null, name: '', fullName: '', email: '', answers: {}, files: [], sent: false,
    cv: null, cvDone: false, fromCv: {}, feature: { cv: false },
    prefs: { style: 'surprise', audience: [], showContact: ['email', 'links'], noPhoto: false, calm: reducedMotion, bigText: false, mainPhoto: '' }
  });
  const load = () => {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null') || {}; const b = blank(); return { ...b, ...d, feature: { ...b.feature, ...(d.feature || {}) }, prefs: { ...b.prefs, ...(d.prefs || {}) } }; }
    catch { return blank(); }
  };
  let S = load(), saveTimer, syncTimer;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 250); };

  // ---------- counting which screens people reach (a number per screen per day, nothing about the person) ----------
  const COUNTED = new Set(['you', 'stuff', 'found', 'look', 'send', 'done']);
  const counted = new Set();
  function count(step) {
    if (step === 'done') step = 'sent_view';
    if (!['you', 'stuff', 'found', 'look', 'send', 'landed', 'sent', 'resumed'].includes(step) && !/^r_/.test(step)) return;
    if (counted.has(step)) return; counted.add(step);
    try { fetch(`${API}/step`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ s: step }), keepalive: true }).catch(() => {}); } catch {}
  }

  // ---------- api ----------
  let starting = null;
  async function ensureSession() {
    if (S.id && S.token) return;
    if (!starting) {
      starting = fetch(`${API}/start`, { method: 'POST' }).then((r) => r.json()).then((j) => {
        if (!j.ok) throw new Error(j.error || 'could not start');
        S.id = j.id; S.token = j.token; S.files = []; S.feature.cv = !!j.cv; save();
      }).finally(() => { starting = null; });
    }
    await starting;
  }
  const fileUrl = (f) => `${API}/file?id=${S.id}&f=${f.id}&t=${encodeURIComponent(S.token)}`;
  const NICE = { 'file too big': 'That file is bigger than 8 MB.', 'too many files': 'That is the most of that kind you can add.', 'length required': 'Your browser did not say how big that file is. Try another browser.', locked: 'This page has been handed over, so it cannot change.' };
  const nice = (m) => NICE[m] || m || 'Upload failed';
  function put(blob, { kind, name, q }, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', `${API}/file?id=${S.id}&kind=${kind}&name=${encodeURIComponent(name)}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      xhr.setRequestHeader('X-Portfolio-Token', S.token);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let j = {}; try { j = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status === 200 && j.ok) resolve(j.file);
        else { const err = new Error(nice(j.error || `error ${xhr.status}`)); err.status = xhr.status; reject(err); }
      };
      xhr.onerror = () => reject(new Error('Could not reach the server. Check your connection.'));
      xhr.send(blob);
    });
  }
  async function upload(blob, meta, onProgress) {
    await ensureSession();
    try { var file = await put(blob, meta, onProgress); }
    catch (e) {
      if (e.status !== 403) throw e;                  // the draft is gone (cleared on our side): start a new one and retry once
      S.id = S.token = null; S.files = []; await ensureSession();
      file = await put(blob, meta, onProgress);
    }
    S.files.push(file); save();
    return file;
  }
  async function removeFile(f) {
    S.files = S.files.filter((x) => x.id !== f.id);
    if (S.cv && S.cv.fileId === f.id) { S.cv = null; S.cvDone = false; setCvNote(); }
    save();
    try { await fetch(`${API}/file?id=${S.id}&f=${f.id}`, { method: 'DELETE', headers: { 'X-Portfolio-Token': S.token } }); } catch {}
  }

  // ---------- your stuff: one drop zone, each file gets a "this is..." chooser ----------
  const local = new Map();            // file id -> object URL, for things added in this visit
  const localFiles = new Map();       // file id -> the File itself (to read a CV without downloading it again)
  let pending = [];
  const MAX_EDGE = 2000;
  async function prepImage(file) {
    const isPng = /png$/i.test(file.type);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;   // HEIC and the like: send as is (server accepts it)
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 2.5e6) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.9, 0.8, 0.7]) {
        const blob = await new Promise((r) => c.toBlob(r, isPng ? 'image/png' : 'image/jpeg', q));
        if (blob && blob.size < 7.5e6) return blob;
      }
    } catch { /* fall through and send the original */ }
    return file;
  }
  const fmtSize = (n) => n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
  const extOf = (name) => (name.split('.').pop() || '').toLowerCase();
  const CVISH = /(^|[^a-z])(cv|resume|résumé|curriculum)/i;
  const hasCv = () => S.files.some((f) => f.kind === 'cv');

  // What a file is by default. The visitor can change it on its card.
  function guess(file) {
    const ext = extOf(file.name);
    if (ext === 'svg' || file.type === 'image/svg+xml') return { kind: 'file', q: 'logo' };
    if (file.type.startsWith('image/') || /^(heic|heif)$/.test(ext)) return { kind: 'photo', image: true };
    if (ext === 'pdf' || ext === 'docx') return !hasCv() && (CVISH.test(file.name) || ext === 'docx') ? { kind: 'cv' } : { kind: 'file', q: 'other' };
    if (['pptx', 'xlsx', 'txt', 'md', 'csv', 'rtf'].includes(ext)) return { kind: 'file', q: 'other' };
    return null;
  }
  const LABEL_BODY = { me: { kind: 'photo' }, work: { kind: 'work' }, logo: { kind: 'file', q: 'logo' }, cv: { kind: 'cv' }, other: { kind: 'file', q: 'other' } };
  const labelOf = (f) => f.kind === 'photo' ? 'me' : f.kind === 'work' ? 'work' : f.kind === 'cv' ? 'cv' : f.q === 'logo' ? 'logo' : 'other';
  const typeOf = (f) => { const m = f.mime || ''; return m === 'image/svg+xml' ? 'svg' : /^image\//.test(m) ? 'image' : m === 'application/pdf' ? 'pdf' : /wordprocessingml/.test(m) ? 'docx' : 'other'; };
  const OPTIONS = {
    image: [['me', 'Me'], ['work', 'My work'], ['logo', 'My logo'], ['other', 'Something else']],
    svg: [['logo', 'My logo'], ['work', 'My work'], ['other', 'Something else']],
    pdf: [['cv', 'My CV'], ['other', 'Something I made'], ['logo', 'My logo']],
    docx: [['cv', 'My CV'], ['other', 'Something I made']],
    other: [['other', 'Something I made']]
  };
  const BADGE = { pdf: 'PDF', docx: 'DOC', other: 'FILE' };

  function cardHtml(f) {
    const t = typeOf(f), label = labelOf(f), pic = t === 'image' || t === 'svg';
    const main = S.prefs.mainPhoto && S.files.some((x) => x.id === S.prefs.mainPhoto && x.kind === 'photo') ? S.prefs.mainPhoto : (S.files.find((x) => x.kind === 'photo') || {}).id;
    const opts = OPTIONS[t].map(([v, l]) => `<option value="${v}" ${v === label ? 'selected' : ''}>${l}</option>`).join('');
    const askCv = (t === 'pdf' || t === 'docx') && !hasCv() && label === 'other';
    return `<div class="card" data-id="${f.id}">
      ${pic ? `<img class="pic" alt="${esc(f.name)}" src="${esc(local.get(f.id) || fileUrl(f))}">` : `<div class="pic">${BADGE[t] || 'FILE'}</div>`}
      ${label === 'me' ? `<button type="button" class="star-b" data-star="${f.id}" aria-pressed="${f.id === main}" aria-label="Use as my main photo">★</button>` : ''}
      ${label === 'me' && f.id === main ? '<span class="tagmain">main</span>' : ''}
      <button type="button" class="x" data-del="${f.id}" aria-label="Remove ${esc(f.name)}">×</button>
      <div class="meta"><span class="nm">${esc(f.name)}</span>${fmtSize(f.size)}
        <select data-label="${f.id}" aria-label="What is ${esc(f.name)}?" ${OPTIONS[t].length < 2 ? 'disabled' : ''}>${opts}</select>
        ${askCv ? `<span class="ask"><button type="button" data-cv="${f.id}">Is this your CV? Yes</button></span>` : ''}
        ${f.err ? `<span class="msg">${esc(f.err)}</span>` : ''}</div></div>`;
  }
  function renderCards() {
    $('#cards').innerHTML = S.files.map(cardHtml).join('') + pending.map((p) => `<div class="card ${p.error ? 'err' : ''}">
        ${p.url ? `<img class="pic" alt="" src="${esc(p.url)}">` : '<div class="pic">…</div>'}
        ${p.error ? '' : `<span class="bar2"><i style="width:${Math.round(p.progress * 100)}%"></i></span>`}
        <button type="button" class="x" data-drop="${p.key}" aria-label="Dismiss">×</button>
        <div class="meta"><span class="nm">${esc(p.name)}</span>${p.error ? `<span class="msg">${esc(p.error)}</span>` : 'uploading…'}</div></div>`).join('');
  }
  async function handleFiles(files) {
    for (const file of files) {
      const g = guess(file);
      if (!g) { pending.push({ key: Math.random().toString(36).slice(2), name: file.name, url: '', progress: 0, error: file.name.toLowerCase().endsWith('.zip') ? 'We cannot take zip files. Add the files one by one.' : 'We cannot take that kind of file.' }); renderCards(); continue; }
      const p = { key: Math.random().toString(36).slice(2), name: file.name, url: g.image ? URL.createObjectURL(file) : '', progress: 0, error: '' };
      pending.push(p); renderCards();
      try {
        let blob = file, name = file.name;
        if (g.image) { blob = await prepImage(file); name = file.name.replace(/\.\w+$/, '') + (blob.type === 'image/png' ? '.png' : blob.type === 'image/jpeg' ? '.jpg' : '.' + (extOf(file.name) || 'img')); }
        const f = await upload(blob, { kind: g.kind, q: g.q, name }, (x) => { p.progress = x; renderCards(); });
        if (p.url) local.set(f.id, p.url);
        localFiles.set(f.id, file);
        pending = pending.filter((x) => x !== p);
        if (f.kind === 'cv') readCv(f);
      } catch (e) { p.error = e.message || 'Upload failed'; }
      renderCards();
    }
  }
  const drop = $('#drop'), anyInput = $('#file-any');
  drop.addEventListener('click', () => anyInput.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); anyInput.click(); } });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => handleFiles([...e.dataTransfer.files]));
  anyInput.addEventListener('change', () => { handleFiles([...anyInput.files]); anyInput.value = ''; });

  async function relabel(f, label) {
    const body = { f: f.id, ...LABEL_BODY[label] };
    const r = await fetch(`${API}/file/relabel?id=${S.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portfolio-Token': S.token }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'Could not change that.');
    f.kind = body.kind; f.q = body.q || null; delete f.err; save();
    if (S.cv && S.cv.fileId === f.id && f.kind !== 'cv') { S.cv = null; S.cvDone = false; setCvNote(); }
    if (f.kind === 'cv') readCv(f);
  }
  $('#cards').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]'), star = e.target.closest('[data-star]'), dismiss = e.target.closest('[data-drop]'), cv = e.target.closest('[data-cv]');
    if (del) { const f = S.files.find((x) => x.id === del.dataset.del); if (f) { await removeFile(f); renderCards(); } }
    if (star) { S.prefs.mainPhoto = star.dataset.star; save(); renderCards(); }
    if (dismiss) { pending = pending.filter((p) => p.key !== dismiss.dataset.drop); renderCards(); }
    if (cv) { const f = S.files.find((x) => x.id === cv.dataset.cv); if (f) { try { await relabel(f, 'cv'); } catch (er) { f.err = er.message; } renderCards(); } }
  });
  $('#cards').addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-label]'); if (!sel) return;
    const f = S.files.find((x) => x.id === sel.dataset.label); if (!f) return;
    try { await relabel(f, sel.value); } catch (er) { f.err = er.message; }
    renderCards();
  });

  // ---------- reading the CV (the text is read in this browser; only the text is sent, and only if reading is switched on) ----------
  let cvPromise = null;
  function setCvNote() {
    const c = S.cv, el = $('#cv-status');
    el.textContent = !c ? '' : c.status === 'reading' ? 'Reading your CV…' : c.status === 'ready' ? 'We found some things in your CV. You will check them on the next screen.' : c.status === 'none' ? 'We could not read much from that CV, so we will ask the questions by hand.' : '';
  }
  function readCv(f) {
    if (!S.feature.cv) return Promise.resolve();
    S.cv = { status: 'reading', fileId: f.id }; S.cvDone = false; save(); setCvNote(); renderProgress();
    cvPromise = (async () => {
      let next = { status: 'none', fileId: f.id };
      try {
        const blob = localFiles.get(f.id) || await (await fetch(fileUrl(f))).blob();
        const { cvText } = await import('./cv-extract.js');
        const text = await cvText(blob instanceof File ? blob : new File([blob], f.name, { type: f.mime }));
        if (text.length >= 80) {
          const r = await fetch(`${API}/cv/read?id=${S.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portfolio-Token': S.token }, body: JSON.stringify({ text, name: S.name, fullName: S.fullName }) });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.ok && j.available && j.found) next = { status: 'ready', fileId: f.id, found: j.found };
          else if (r.ok && j.ok && !j.available) next = { status: 'off', fileId: f.id };
        }
      } catch { /* leave it as "none": the questions are asked by hand */ }
      if (S.cv && S.cv.fileId === f.id) { S.cv = next; save(); setCvNote(); renderProgress(); }
    })();
    return cvPromise;
  }

  // What the CV said, turned into answers. Only boxes that are still empty are filled, and the visitor ticks what to use.
  const role = (r) => `${r.title}${r.org ? `, ${r.org}` : ''}${r.from || r.to ? ` (${r.from || ''}${r.to ? ` to ${r.to}` : ''})` : ''}${r.summary ? `. ${r.summary}` : ''}`;
  function cvItems(f) {
    const items = [];
    if (f.fullName) items.push({ id: 'fullName', label: 'Your full name', text: f.fullName, apply: () => { if (!S.fullName) S.fullName = f.fullName; } });
    if (f.location) items.push({ id: 'where', label: 'Where you are based', text: f.location, qid: 'where', value: f.location });
    if (f.languages.length) items.push({ id: 'languages', label: 'Languages', text: f.languages.join(', '), qid: 'languages', value: f.languages.join(', ') });
    if (f.roles.length) items.push({ id: 'role', label: 'What you do now', text: role(f.roles[0]), qid: 'role', value: role(f.roles[0]) });
    if (f.roles.length > 1) items.push({ id: 'past', label: 'Earlier roles', text: f.roles.slice(1).map(role).join('\n'), qid: 'past_roles', value: f.roles.slice(1).map(role).join('\n') });
    if (f.education.length) { const t = f.education.map((e) => [e.what, e.where, e.when].filter(Boolean).join(', ')).join('\n'); items.push({ id: 'education', label: 'Study', text: t, qid: 'education', value: t }); }
    if (f.skills.length) items.push({ id: 'skills', label: 'Skills', text: f.skills.join(', '), qid: 'skills', value: f.skills.join(', ') });
    if (f.links.length) items.push({ id: 'links', label: 'Links', text: f.links.join('\n'), qid: 'links', value: f.links.join('\n') });
    return items;
  }
  function renderFound() {
    const c = S.cv, box = $('#found-list');
    if (!c || c.status !== 'ready') { box.innerHTML = ''; $('#found-state').textContent = c && c.status === 'reading' ? 'Still reading your CV…' : ''; return; }
    $('#found-state').textContent = '';
    box.innerHTML = cvItems(c.found).map((it) => `<label class="found"><input type="checkbox" data-item="${it.id}" checked><div><b>${esc(it.label)}</b><span>${esc(it.text)}</span></div></label>`).join('');
  }
  function useFound() {
    const c = S.cv; if (!c || c.status !== 'ready') return;
    const ticked = new Set($$('#found-list [data-item]:checked').map((i) => i.dataset.item));
    for (const it of cvItems(c.found)) {
      if (!ticked.has(it.id)) continue;
      if (it.apply) it.apply(); else if (!(S.answers[it.qid] || '').trim()) { S.answers[it.qid] = it.value; S.fromCv[it.qid] = true; }
    }
    $('#fullName').value = S.fullName || '';
    S.cvDone = true; save();
  }

  // ---------- look and feel ----------
  $('#styles').innerHTML = window.PC_STYLES.map((s) => `
    <label class="style"><input type="radio" name="style" value="${s.id}" ${S.prefs.style === s.id ? 'checked' : ''}>
      <div class="pic ${s.id === 'surprise' ? 'surprise' : ''}" ${s.id === 'surprise' ? '' : `style="background-image:url(img/style-${s.id}.jpg)"`}>${s.id === 'surprise' ? '?' : ''}</div>
      <div class="cap"><b>${esc(s.name)}</b><span>${esc(s.mood)}</span>${s.href ? `<a href="${s.href}" target="_blank" rel="noopener">See an example ↗</a>` : ''}</div></label>`).join('');
  $('#styles').addEventListener('change', (e) => { if (e.target.name === 'style') { S.prefs.style = e.target.value; touch(); } });
  const chipGroup = (el, items, key) => {
    el.innerHTML = items.map(([id, label]) => `<label class="chip"><input type="checkbox" value="${id}" ${S.prefs[key].includes(id) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('');
    el.addEventListener('change', () => { S.prefs[key] = $$('input:checked', el).map((i) => i.value); touch(); });
  };
  chipGroup($('#audience'), window.PC_AUDIENCE, 'audience');
  chipGroup($('#showContact'), window.PC_CONTACT_SHOW, 'showContact');
  const applyDisplay = () => { document.body.classList.toggle('big', !!S.prefs.bigText); document.body.classList.toggle('calm', !!S.prefs.calm); };
  [['noPhoto', 'noPhoto'], ['calm', 'calm'], ['bigText', 'bigText']].forEach(([id, key]) => {
    const el = $('#' + id); el.checked = !!S.prefs[key];
    el.addEventListener('change', () => { S.prefs[key] = el.checked; applyDisplay(); touch(); });
  });
  applyDisplay();
  ['name', 'fullName', 'email'].forEach((id) => { const el = $('#' + id); el.value = S[id] || ''; el.addEventListener('input', () => { S[id] = el.value; el.classList.remove('bad'); touch(); }); });

  // ---------- screens ----------
  // The "check your CV" screen is in the flow only while there is a CV result nobody has dealt with yet.
  const flow = () => ['you', 'stuff', ...(S.cv && S.cv.status === 'ready' && !S.cvDone ? ['found'] : []), 'look', 'send'];
  const TITLES = { you: 'You', stuff: 'Your stuff', found: 'Check', look: 'Style', send: 'Send' };
  function renderProgress(name) {
    name = name || current;
    const nav = $('#progress'), f = flow(), i = f.indexOf(name);
    nav.hidden = i < 0;
    $('#progress-list').innerHTML = f.map((s, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}" ${k === i ? 'aria-current="step"' : ''}>${TITLES[s]}</li>`).join('');
  }
  let current = 'you';
  function go(name, push = true) {
    current = name;
    $$('.screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
    $('#hero').hidden = name !== 'you';
    renderProgress(name);
    if (name === 'stuff') { renderCards(); setCvNote(); }
    if (name === 'found') renderFound();
    if (name === 'send') renderSummary();
    if (name === 'done') renderDone();
    if (COUNTED.has(name)) count(name);
    if (push) history.pushState({ s: name }, '', '#' + name);
    window.scrollTo({ top: 0 });
    const h = $(`#s-${name} h2`); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  window.addEventListener('popstate', (e) => {
    const s = e.state && e.state.s;
    go(s && $(`#s-${s}`) && !(s === 'round' && !openRoundId) ? s : (S.sent ? 'done' : 'you'), false);
  });
  const timeout = (ms) => new Promise((r) => setTimeout(r, ms));
  async function next(from) {
    const err = $(`#err-${from}`);
    if (err) err.textContent = '';
    if (from === 'you') {
      const name = $('#name').value.trim(), email = $('#email').value.trim();
      if (!name) { $('#name').classList.add('bad'); $('#name').focus(); err.textContent = 'Please tell us what to call you.'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { $('#email').classList.add('bad'); $('#email').focus(); err.textContent = 'Please add an email address so we can send you your page.'; return; }
    }
    if (from === 'stuff') {
      if (pending.some((p) => !p.error)) { err.textContent = 'Your files are still uploading. Give them a moment, then continue.'; return; }
      if (S.cv && S.cv.status === 'reading' && cvPromise) { $('#cv-status').textContent = 'Reading your CV, one moment…'; await Promise.race([cvPromise, timeout(25000)]); }
    }
    const f = flow(); const i = f.indexOf(from);
    go(f[Math.min(i + 1, f.length - 1)]);
  }
  // Enter in a text box moves on to the next screen. It must never send the whole form from an early screen.
  $('#form').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('input[type=text],input[type=email]')) return;
    if (current !== 'send') { e.preventDefault(); if (current === 'you') next('you'); }
  });
  function back(from) { const f = flow(); const i = f.indexOf(from); go(f[Math.max(0, i - 1)]); }
  $$('[data-next]').forEach((b) => b.addEventListener('click', () => next(b.dataset.next)));
  $$('[data-back]').forEach((b) => b.addEventListener('click', () => back(b.dataset.back)));
  $('#found-use').addEventListener('click', () => { useFound(); go('look'); });
  $('#found-skip').addEventListener('click', () => { S.cvDone = true; save(); go('look'); });

  function renderSummary() {
    const n = (k) => S.files.filter((f) => f.kind === k).length;
    const answered = Object.values(S.answers).filter((v) => v && v.trim()).length;
    const style = (window.PC_STYLES.find((s) => s.id === S.prefs.style) || {}).name || 'Surprise me';
    const bits = [`<li><b>${n('photo')}</b> photo${n('photo') === 1 ? '' : 's'} of you</li>`];
    if (n('work')) bits.push(`<li><b>${n('work')}</b> of your work</li>`);
    if (n('cv')) bits.push(`<li><b>CV</b> added${S.cv && S.cv.status === 'ready' ? ' and read' : ''}</li>`);
    const other = n('file'); if (other) bits.push(`<li><b>${other}</b> other file${other === 1 ? '' : 's'}</li>`);
    if (answered) bits.push(`<li><b>${answered}</b> answer${answered === 1 ? '' : 's'}${Object.keys(S.fromCv).length ? ' (some from your CV)' : ''}</li>`);
    bits.push(`<li>Style: <b>${esc(style)}</b></li>`);
    $('#summary').innerHTML = bits.join('');
    $('#priv-cv').hidden = !S.feature.cv;
  }

  // ---------- send ----------
  const form = $('#form'), errEl = $('#err');
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); stopDictation(); errEl.textContent = '';
    const name = $('#name').value.trim(), email = $('#email').value.trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { go('you'); $('#err-you').textContent = 'Please add your name and a valid email first.'; return; }
    if (!$('#consent').checked) { errEl.textContent = 'Please tick the box to say you are happy for us to use your answers.'; $('#consent').focus(); return; }
    if (pending.some((p) => !p.error)) { errEl.textContent = 'Your files are still uploading. Give them a moment, then send.'; return; }
    const btn = $('#send-btn'); btn.disabled = true; btn.firstChild.textContent = 'Sending… ';
    try {
      await ensureSession();
      const res = await fetch(`${API}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: S.id, token: S.token, name, fullName: $('#fullName').value.trim(), email, consent: true, website: $('#website').value, answers: S.answers, prefs: S.prefs }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
      S.name = name; S.email = email; S.sent = true; S.synced = { ...S.answers }; save(); count('sent');
      go('done');
    } catch (e2) { errEl.textContent = e2.message; }
    btn.disabled = false; btn.firstChild.textContent = 'Send it to wiskers ';
  });

  // keeps the server copy current once the form has been sent
  const setSaved = (t) => { const el = $('#saved'); if (el) el.textContent = t; };
  // Answers typed after sending are kept in S.dirty until the server confirms them. A failed save is retried, a closing tab sends what is left,
  // and a come-back link never replaces answers the server has not seen yet.
  let retries = 0;
  // What the server last confirmed. Only answers that differ from it are sent after the first send, and the server merges them in.
  const changes = () => {
    const base = S.synced || {}, out = {};
    for (const k of Object.keys(S.answers)) if ((S.answers[k] || '') !== (base[k] || '')) out[k] = S.answers[k] || '';
    for (const k of Object.keys(base)) if (!(k in S.answers) && base[k]) out[k] = '';
    return out;
  };
  const syncBody = (answers) => JSON.stringify({ id: S.id, token: S.token, name: S.name, fullName: S.fullName, email: S.email, consent: true, website: '', answers: answers || changes(), prefs: S.prefs });
  async function syncNow() {
    if (!S.sent || !S.id) return;
    clearTimeout(syncTimer);
    const sent = { ...S.answers };
    let r, j;
    try { r = await fetch(`${API}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: syncBody() }); j = await r.json().catch(() => ({})); }
    catch { r = null; }
    if (r && r.ok && j.ok) { retries = 0; S.synced = sent; S.dirty = Object.keys(changes()).length > 0; save(); setSaved(S.dirty ? 'Saving…' : 'Saved'); if (S.dirty) syncTimer = setTimeout(syncNow, 600); return; }
    // A refusal that waiting cannot fix (too much text, a draft that no longer exists): say so instead of retrying for ever.
    if (r && r.status !== 429 && r.status < 500) { setSaved(r.status === 413 ? 'Too much text to save. Please shorten your longest answers.' : r.status === 403 ? 'This page could not be found. Please open your come-back link again.' : `Not saved: ${j.error || 'please check your name and email'}`); return; }
    setSaved('Not saved yet. We will keep trying.');
    syncTimer = setTimeout(syncNow, Math.min(60000, 3000 * 2 ** retries++));
  }
  const flushNow = () => { if (S.sent && S.id && Object.keys(changes()).length) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} try { fetch(`${API}/submit`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: syncBody() }).catch(() => {}); } catch {} } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
  window.addEventListener('pagehide', flushNow);
  function touch() { save(); if (S.sent) { S.dirty = true; setSaved('Saving…'); clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1200); } }

  // ---------- after sending: the done screen, the come-back link and the rounds ----------
  const resumeUrl = () => `${location.origin}${location.pathname}#resume=${S.id}.${S.token}`;
  function renderDone() {
    $('#done-name').textContent = S.name || 'thanks'; $('#done-email').textContent = S.email;
    $('#rounds').innerHTML = window.PC_ROUNDS.map((r) => {
      const qs = roundQueue(r), n = qs.filter((id) => (S.answers[id] || '').trim()).length, cv = r.ids.filter((id) => S.fromCv[id] && (S.answers[id] || '').trim()).length;
      return `<li><div class="rt"><b>${esc(r.title)}</b><span>${n ? `${n} of ${qs.length} answered` : `${qs.length} short prompts`}${cv ? ' · some filled from your CV' : ''}${hasCv() && r.id === 'work' ? ' · your CV covers the rest' : ''}</span></div><button type="button" class="ghost ${n ? 'has' : ''}" data-round="${r.id}">${n ? 'Add more' : 'Start'}</button></li>`;
    }).join('');
    if (S.id && S.token) $('#resume-link').value = resumeUrl();
  }
  $('#rounds').addEventListener('click', (e) => { const b = e.target.closest('[data-round]'); if (b) openRound(b.dataset.round); });
  $('#resume-copy').addEventListener('click', async () => {
    const input = $('#resume-link'), b = $('#resume-copy');
    try { await navigator.clipboard.writeText(input.value); } catch { input.select(); document.execCommand && document.execCommand('copy'); }
    b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1800);
  });
  $('#edit-stuff').addEventListener('click', () => go('stuff'));
  $('#edit-look').addEventListener('click', () => go('look'));
  $('#download').addEventListener('click', () => {
    const lines = [`Portfolio creator answers for ${S.name}`, ''];
    window.PC_SECTIONS.forEach((sec) => sec.questions.forEach((q) => { const a = (S.answers[q.id] || '').trim(); if (a) lines.push(q.label, a, ''); }));
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: 'my-answers.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  // ---------- a round of questions ----------
  // Chrome and Safari have built-in dictation. Firefox does not (or has one that never starts), so it, and anything else without it,
  // uses on-device speech to text instead: see dictate-worker.js. Nothing is uploaded either way.
  const SR_RAW = window.SpeechRecognition || window.webkitSpeechRecognition;
  const SR = SR_RAW && !/Firefox\//.test(navigator.userAgent) ? SR_RAW : null;
  const canLocalDictate = !SR && typeof Worker !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));
  let openRoundId = null;
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a3.2 3.2 0 0 0-3.2 3.2v6.1a3.2 3.2 0 0 0 6.4 0V5.7A3.2 3.2 0 0 0 12 2.5z"/><path d="M5.5 10.8v1a6.5 6.5 0 0 0 13 0v-1"/><path d="M12 18.3v3.2M8.3 21.5h7.4"/></svg>';
  // The rounds look like a conversation: one question at a time, your answers stack up above it. It is a script, not an AI: the same
  // questions in the same order, so nothing here reads or "understands" what you type. If a CV is attached we skip what it already says.
  const CV_COVERS = new Set(['role', 'past_roles', 'skills', 'education', 'languages']);
  const covered = (id) => hasCv() && CV_COVERS.has(id) && !(S.answers[id] || '').trim();
  const roundQueue = (r) => r.ids.filter((id) => window.PC_QUESTION(id) && !covered(id)).concat(r.id === 'work' && hasCv() ? ['cv_gaps'] : []);
  const questionOf = (id) => id === 'cv_gaps' ? window.PC_CV_GAP : window.PC_QUESTION(id);
  function openRound(id) {
    const round = window.PC_ROUNDS.find((r) => r.id === id); if (!round) return;
    openRoundId = id;
    $('#t-round').textContent = round.title; $('#round-n').textContent = String(window.PC_ROUNDS.indexOf(round) + 1).padStart(2, '0') + ' / ' + String(window.PC_ROUNDS.length).padStart(2, '0');
    $('#round-blurb').textContent = round.blurb;
    $('#dict-note').textContent = SR ? '' : canLocalDictate ? 'This browser has no built-in dictation, so the mic works on your own device: the first time it fetches a speech model (about 80 MB, once). Your voice is never uploaded.' : 'This browser cannot take dictation, so please type your answers.';
    const queue = roundQueue(round), skipped = new Set(); let editing = null;
    const answered = (qid) => !!(S.answers[qid] || '').trim();
    const bot = (t, extra = '') => `<li class="turn bot"><div class="bub">${t}${extra}</div></li>`;
    const me = (qid) => `<li class="turn me"><div class="bub">${esc(S.answers[qid])}</div><button type="button" class="link edit" data-edit="${qid}">Edit</button></li>`;
    function render() {
      const cur = editing || queue.find((qid) => !answered(qid) && !skipped.has(qid));
      const parts = [];
      if (hasCv() && round.id === 'work') parts.push(bot('Your CV covers your jobs, study, skills and languages, so I will not ask those again.'));
      queue.forEach((qid) => {
        const q = questionOf(qid);
        if (qid === cur) return;
        if (answered(qid)) {
          parts.push(bot(esc(q.label), S.fromCv[qid] ? '<span class="fromcv">from your CV: check it</span>' : ''), me(qid));
        } else if (skipped.has(qid)) parts.push(bot(esc(q.label)), `<li class="turn me skipped"><div class="bub">Skipped</div><button type="button" class="link edit" data-edit="${qid}">Answer</button></li>`);
      });
      if (cur) {
        const q = questionOf(cur), n = queue.indexOf(cur) + 1;
        parts.push(bot(esc(q.label), q.help ? `<span class="help">${esc(q.help)}</span>` : '') + `<li class="turn composer-row"><div class="q" data-q="${cur}">
            <label class="sr" for="q-${cur}">${esc(q.label)}</label>
            <textarea id="q-${cur}" rows="${q.rows || 3}" maxlength="6000" placeholder="${esc(q.example || 'Type, or tap the mic and talk')}"></textarea>
            <button type="button" class="mic" aria-pressed="false" aria-label="Dictate your answer: ${esc(q.label)}">${MIC}</button>
            <div class="interim" aria-live="off"></div>
          </div>
          <p class="cnav"><span class="pos">${n} of ${queue.length}</span><button type="button" class="ghost" data-skip="${cur}">Skip</button><button type="button" class="send" data-send="${cur}">Send <span aria-hidden="true">→</span></button></p></li>`);
      } else {
        const nextRound = window.PC_ROUNDS.find((r) => r.id !== round.id && roundQueue(r).some((qid) => !(S.answers[qid] || '').trim()));
        parts.push(bot('That is this round. Saved.' + (nextRound ? ` Want to carry on with ${esc(nextRound.title.toLowerCase())}?` : ' That is every round. Thank you.')),
          `<li class="turn composer-row"><p class="cnav">${nextRound ? `<button type="button" class="send" data-round-go="${nextRound.id}">Yes, ${esc(nextRound.title.toLowerCase())} <span aria-hidden="true">→</span></button>` : ''}<button type="button" class="ghost" data-round-done>Back to my page</button></p></li>`);
      }
      $('#round-qs').innerHTML = `<ol class="thread" aria-label="${esc(round.title)}">${parts.join('')}</ol>`;
      $('#round-done').closest('.nav').hidden = true;
      if (cur) {
        const el = $(`.q[data-q="${cur}"]`), ta = $('textarea', el);
        ta.value = S.answers[cur] || '';
        ta.addEventListener('input', () => { S.answers[cur] = ta.value; if (S.fromCv[cur]) { delete S.fromCv[cur]; } touch(); });
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('[data-send]').click(); } });
        setupMic(el, questionOf(cur));
        if (started) ta.focus({ preventScroll: true });
        if (started) el.scrollIntoView({ block: 'center', behavior: reducedMotion || S.prefs.calm ? 'auto' : 'smooth' });
      }
    }
    let started = false;
    const box = $('#round-qs');
    box.onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.send) { stopDictation(); const ta = $('textarea', box); if (!(ta.value || '').trim()) skipped.add(t.dataset.send); editing = null; touch(); started = true; render(); }
      else if (t.dataset.skip) { stopDictation(); skipped.add(t.dataset.skip); editing = null; started = true; render(); }
      else if (t.dataset.edit) { stopDictation(); skipped.delete(t.dataset.edit); editing = t.dataset.edit; started = true; render(); }
      else if (t.dataset.roundGo) { stopDictation(); syncNow(); openRound(t.dataset.roundGo); window.scrollTo(0, 0); }
      else if ('roundDone' in t.dataset) { stopDictation(); syncNow(); go('done'); }
    };
    setSaved('');
    count('r_' + id);
    render(); started = true;
    go('round');
  }
  $('#round-back').addEventListener('click', () => { stopDictation(); syncNow(); go('done'); });
  $('#round-done').addEventListener('click', () => { stopDictation(); syncNow(); go('done'); });

  // ---- on-device dictation ----
  const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
  let dw = null, dwReady = null, dwSeq = 0; const dwWaiters = new Map();
  function localWorker(say) {
    if (dw) return dw;
    dw = new Worker('dictate-worker.js', { type: 'module' });
    dw.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') say(`Getting the speech model, once only (${m.mb} MB): ${m.pct}%`);
      else if (m.type === 'ready') dwReady.resolve();
      else if (m.type === 'text') { const w = dwWaiters.get(m.id); if (w) { dwWaiters.delete(m.id); w.resolve(m.text); } }
      else if (m.type === 'error') { const w = m.id && dwWaiters.get(m.id); if (w) { dwWaiters.delete(m.id); w.reject(new Error(m.message)); } else if (dwReady) dwReady.reject(new Error(m.message)); }
    };
    dw.onerror = (e) => { if (dwReady) dwReady.reject(new Error(e.message || 'The speech engine could not start.')); };
    return dw;
  }
  function loadModel(say) {
    if (dwReady) return dwReady.promise;
    dwReady = deferred();
    const english = (navigator.language || 'en').toLowerCase().startsWith('en');
    localWorker(say).postMessage({ type: 'load', english });
    dwReady.promise.catch(() => { dwReady = null; if (dw) { dw.terminate(); dw = null; } });
    return dwReady.promise;
  }
  async function toPcm(blob) {
    const Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx({ sampleRate: 16000 });
    try { return new Float32Array((await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0)); } finally { ctx.close(); }
  }
  const WHISPER_LANG = { fr: 'french', de: 'german', es: 'spanish', it: 'italian', pt: 'portuguese', nl: 'dutch', pl: 'polish', tr: 'turkish', ru: 'russian', ar: 'arabic', hi: 'hindi', ja: 'japanese', zh: 'chinese' };
  async function transcribe(blob, say) {
    await loadModel(say);
    const pcm = await toPcm(blob), id = ++dwSeq, w = deferred();
    dwWaiters.set(id, w);
    const code = (navigator.language || 'en').slice(0, 2).toLowerCase();
    dw.postMessage({ type: 'transcribe', id, audio: pcm, language: code === 'en' ? null : (WHISPER_LANG[code] || null) }, [pcm.buffer]);
    return w.promise;
  }
  function insertText(ta, text) {
    const first = !ta.value.trim() || /[.!?]\s*$/.test(ta.value);
    ta.value += (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + (first ? text.charAt(0).toUpperCase() + text.slice(1) : text);
    ta.dispatchEvent(new Event('input'));
  }

  let activeDict = null;
  function stopDictation() { if (activeDict) { activeDict.stop(); } }
  function setupMic(qEl, q) {
    const ta = $('textarea', qEl), btn = $('.mic', qEl), interim = $('.interim', qEl);
    const say = (t) => { $('#dict-note').textContent = t; };
    if (SR) {
      btn.addEventListener('click', () => {
        if (activeDict && activeDict.ta === ta) return activeDict.stop();
        stopDictation();
        const rec = new SR(); rec.lang = navigator.language || 'en-GB'; rec.continuous = true; rec.interimResults = true;
        let want = true, committed = ta.value + (ta.value && !/\s$/.test(ta.value) ? ' ' : '');
        const cap = (t) => (!committed || /[.!?]\s*$/.test(committed)) ? t.charAt(0).toUpperCase() + t.slice(1) : t;
        rec.onresult = (e) => {
          let live = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i], t = r[0].transcript;
            if (r.isFinal) committed += cap(t.trim()) + ' '; else live += t;
          }
          ta.value = committed; interim.textContent = live; S.answers[q.id] = ta.value; touch();
        };
        rec.onerror = (e) => {
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want = false; say('The microphone is blocked. Allow it in the address bar, or just type.'); }
          else if (e.error === 'audio-capture') { want = false; say('No microphone found.'); }
          else if (e.error === 'network') { want = false; say('Dictation needs an internet connection.'); }
        };
        rec.onend = () => { if (want) { try { rec.start(); return; } catch {} } btn.classList.remove('live'); btn.setAttribute('aria-pressed', 'false'); ta.classList.remove('live'); interim.textContent = ''; if (activeDict && activeDict.ta === ta) activeDict = null; };
        activeDict = { ta, stop() { want = false; try { rec.stop(); } catch {} } };
        btn.classList.add('live'); btn.setAttribute('aria-pressed', 'true'); ta.classList.add('live'); say('');
        try { rec.start(); } catch { say('Could not start dictation. Try again.'); }
      });
    } else if (canLocalDictate) {
      let rec = null, stream = null, chunks = [], timer = null, busy = false;
      const state = (s) => {
        btn.classList.toggle('live', s === 'rec'); btn.classList.toggle('busy', s === 'busy'); btn.setAttribute('aria-pressed', String(s === 'rec')); ta.classList.toggle('live', s === 'rec');
        interim.textContent = s === 'rec' ? 'Listening. Tap the mic again when you have finished.' : s === 'busy' ? 'Writing it down…' : '';
      };
      const stop = () => { if (rec && rec.state === 'recording') rec.stop(); };
      btn.addEventListener('click', async () => {
        if (busy) return;
        if (rec && rec.state === 'recording') return stop();
        stopDictation();
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
        catch (e) { say(e && e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it in the address bar, or just type.' : 'No microphone found.'); return; }
        const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
        rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); chunks = [];
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.onstop = async () => {
          clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); if (activeDict && activeDict.ta === ta) activeDict = null;
          const blob = new Blob(chunks, { type: rec.mimeType || mime });
          if (blob.size < 2000) { state('idle'); return; }
          busy = true; state('busy');
          try {
            const text = await transcribe(blob, say);
            say('');
            if (text) { insertText(ta, text); S.answers[q.id] = ta.value; touch(); }
            else say('We did not catch anything. Try again, a little closer to the microphone.');
          } catch (err) { say(`Dictation did not work in this browser (${err.message}). Please type your answer.`); }
          busy = false; state('idle');
        };
        rec.start(); state('rec'); say('');
        loadModel(say).then(() => say('')).catch(() => {});   // start fetching the model while they talk
        activeDict = { ta, stop };
        timer = setTimeout(stop, 120000);
      });
    } else { btn.hidden = true; }
  }

  window.addEventListener('beforeunload', (e) => { if (pending.some((p) => !p.error) || (S.sent && S.dirty)) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- start up ----------
  // A come-back link looks like  #resume=<id>.<token>. The part after # is never sent to any server. We load that draft, then clear the address.
  async function resumeFromLink(id, token) {
    history.replaceState(null, '', location.pathname);
    try {
      const r = await fetch(`${API}/draft?id=${encodeURIComponent(id)}`, { headers: { 'X-Portfolio-Token': token } });
      if (!r.ok) throw new Error('gone');
      const d = await r.json();
      const b = blank(), local = S.id === id && S.dirty ? S : null, mine = local ? (() => { const base = local.synced || {}, o = {}; for (const k of Object.keys(local.answers)) if ((local.answers[k] || '') !== (base[k] || '')) o[k] = local.answers[k]; return o; })() : {};
      S = { ...b, id, token, name: d.name, fullName: d.fullName, email: d.email, answers: { ...(d.answers || {}), ...mine }, synced: { ...(d.answers || {}) }, dirty: !!Object.keys(mine).length, files: d.files || [], sent: d.status !== 'draft' && d.consent, feature: { cv: !!d.cv }, prefs: { ...b.prefs, ...(d.prefs || {}) } };
      save(); count('resumed'); if (S.dirty) syncNow();
      ['name', 'fullName', 'email'].forEach((k) => { $('#' + k).value = S[k] || ''; });
      ['noPhoto', 'calm', 'bigText'].forEach((k) => { $('#' + k).checked = !!S.prefs[k]; });
      $$('#audience input').forEach((i) => { i.checked = S.prefs.audience.includes(i.value); });
      $$('#showContact input').forEach((i) => { i.checked = S.prefs.showContact.includes(i.value); });
      $$('#styles input').forEach((i) => { i.checked = i.value === S.prefs.style; });
      applyDisplay();
      return true;
    } catch { return false; }
  }
  (async () => {
    count('landed');
    const m = /^#resume=([\w-]+)\.([\w-]+)$/.exec(location.hash);
    let resumed = false;
    if (m) resumed = await resumeFromLink(m[1], m[2]);
    else if (S.id && S.token) {
      try {
        const r = await fetch(`${API}/files?id=${S.id}`, { headers: { 'X-Portfolio-Token': S.token } });
        if (r.status === 403) { S.id = S.token = null; S.files = []; S.sent = false; S.cv = null; save(); }
        else if (r.ok) { S.files = (await r.json()).files || []; save(); }
      } catch { /* offline: show what we have */ }
    }
    const want = location.hash.slice(1);
    const start = resumed || S.sent ? 'done' : (['you', 'stuff', 'look', 'send'].includes(want) ? want : 'you');
    history.replaceState({ s: start }, '', '#' + start);
    go(start, false);
    if (S.sent && S.dirty) syncNow();
    if (m && !resumed) $('#err-you').textContent = 'That link has expired or is not right, so we have started a new page for you.';
  })();
})();
