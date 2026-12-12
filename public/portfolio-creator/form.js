/* Portfolio creator form. Plain JS, no libraries. Talks to /api/portfolio/* (src/worker/portfolio.js).
   Everything is optional except a name, an email and the consent box. Answers autosave on this device. */
(() => {
  'use strict';
  const API = '/api/portfolio', KEY = 'wiskers-portfolio-draft-v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  // ---------- state (saved on this device) ----------
  const blank = () => ({ id: null, token: null, name: '', fullName: '', email: '', answers: {}, files: [],
    prefs: { style: 'surprise', audience: [], showContact: ['email', 'links'], noPhoto: false, calm: false, bigText: false, mainPhoto: '' } });
  const load = () => {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null') || {}; const b = blank(); return { ...b, ...d, prefs: { ...b.prefs, ...(d.prefs || {}) } }; }
    catch { return blank(); }
  };
  let S = load(), saveTimer;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 250); };

  // ---------- api ----------
  let starting = null;
  async function ensureSession() {
    if (S.id && S.token) return;
    if (!starting) {
      starting = fetch(`${API}/start`, { method: 'POST' }).then((r) => r.json()).then((j) => {
        if (!j.ok) throw new Error(j.error || 'could not start');
        S.id = j.id; S.token = j.token; S.files = []; save();
      }).finally(() => { starting = null; });
    }
    await starting;
  }
  const fileUrl = (f) => `${API}/file?id=${S.id}&f=${f.id}&t=${encodeURIComponent(S.token)}`;
  function put(blob, { kind, name, q }, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', `${API}/file?id=${S.id}&kind=${kind}&name=${encodeURIComponent(name)}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      xhr.setRequestHeader('X-Portfolio-Token', S.token);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let j = {}; try { j = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status === 200 && j.ok) resolve(j.file);
        else { const err = new Error(j.error || `error ${xhr.status}`); err.status = xhr.status; reject(err); }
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
    S.files = S.files.filter((x) => x.id !== f.id); save();
    try { await fetch(`${API}/file?id=${S.id}&f=${f.id}`, { method: 'DELETE', headers: { 'X-Portfolio-Token': S.token } }); } catch {}
  }

  // ---------- photos ----------
  const local = new Map();            // file id -> object URL for things uploaded in this visit
  const pending = { photo: [], work: [] };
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
  function renderThumbs(kind) {
    const box = $(`#thumbs-${kind}`);
    const done = S.files.filter((f) => f.kind === kind);
    const main = S.prefs.mainPhoto && done.some((f) => f.id === S.prefs.mainPhoto) ? S.prefs.mainPhoto : (done[0] && done[0].id);
    box.innerHTML = done.map((f) => `<div class="th ${kind === 'photo' && f.id === main ? 'main' : ''}" data-id="${f.id}">
        <img alt="${esc(f.name)}" src="${local.get(f.id) || fileUrl(f)}">
        ${kind === 'photo' ? `<button type="button" class="star-b" data-star="${f.id}" aria-pressed="${f.id === main}" aria-label="Use as my main photo">★</button>` : ''}
        <button type="button" class="x" data-del="${f.id}" aria-label="Remove this photo">×</button></div>`).join('') +
      pending[kind].map((p) => `<div class="th ${p.error ? 'err' : ''}"><img alt="" src="${p.url}">${p.error ? `<span class="msg">${esc(p.error)}</span>` : `<span class="bar2"><i style="width:${Math.round(p.progress * 100)}%"></i></span>`}<button type="button" class="x" data-drop="${p.key}" aria-label="Dismiss">×</button></div>`).join('');
    refreshBar();
  }
  async function handleImages(files, kind) {
    for (const file of files) {
      const isHeic = /\.(heic|heif)$/i.test(file.name);
      if (!file.type.startsWith('image/') && !isHeic) continue;
      const p = { key: Math.random().toString(36).slice(2), url: URL.createObjectURL(file), progress: 0, error: '' };
      pending[kind].push(p); renderThumbs(kind);
      try {
        const blob = await prepImage(file);
        const f = await upload(blob, { kind, name: file.name.replace(/\.\w+$/, '') + (blob.type === 'image/png' ? '.png' : blob.type === 'image/jpeg' ? '.jpg' : '.' + (file.name.split('.').pop() || 'img')) }, (x) => { p.progress = x; renderThumbs(kind); });
        local.set(f.id, p.url);
        pending[kind] = pending[kind].filter((x) => x !== p);
      } catch (e) { p.error = e.message || 'Upload failed'; }
      renderThumbs(kind);
    }
  }
  function wireDrop(name, kind, onFiles) {
    const drop = $(`#drop-${name}`), input = $(`#file-${name}`);
    drop.addEventListener('click', () => input.click());
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => onFiles([...e.dataTransfer.files]));
    input.addEventListener('change', () => { onFiles([...input.files]); input.value = ''; });
  }
  ['photo', 'work'].forEach((kind) => {
    wireDrop(kind, kind, (files) => handleImages(files, kind));
    $(`#thumbs-${kind}`).addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]'), star = e.target.closest('[data-star]'), drop = e.target.closest('[data-drop]');
      if (del) { const f = S.files.find((x) => x.id === del.dataset.del); if (f) { await removeFile(f); renderThumbs(kind); } }
      if (star) { S.prefs.mainPhoto = star.dataset.star; save(); renderThumbs(kind); }
      if (drop) { pending[kind] = pending[kind].filter((p) => p.key !== drop.dataset.drop); renderThumbs(kind); }
    });
  });

  // ---------- CV ----------
  const fmtSize = (n) => n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
  function renderCv() {
    const list = S.files.filter((f) => f.kind === 'cv');
    $('#list-cv').innerHTML = list.map((f) => `<li><span>${esc(f.name)} <small>${fmtSize(f.size)}</small></span><button type="button" class="del" data-del="${f.id}">Remove</button></li>`).join('');
  }
  wireDrop('cv', 'cv', async (files) => {
    const file = files[0]; if (!file) return;
    const old = S.files.find((f) => f.kind === 'cv'); if (old) await removeFile(old);
    $('#list-cv').innerHTML = `<li>Uploading ${esc(file.name)}…</li>`;
    try { await upload(file, { kind: 'cv', name: file.name }); } catch (e) { $('#list-cv').innerHTML = `<li class="err">${esc(e.message)}</li>`; return; }
    renderCv(); refreshBar();
  });
  $('#list-cv').addEventListener('click', async (e) => {
    const d = e.target.closest('[data-del]'); if (!d) return;
    const f = S.files.find((x) => x.id === d.dataset.del); if (f) { await removeFile(f); renderCv(); }
  });

  // ---------- logo and other files ----------
  const isPic = (f) => /^image\/(png|jpeg|webp|gif|svg\+xml)/.test(f.mime || '');
  function renderFiles(q) {
    const ul = $(`#list-${q}`);
    ul.innerHTML = S.files.filter((f) => f.kind === 'file' && (f.q || 'other') === q).map((f) => `<li>${isPic(f) ? `<img alt="" width="44" height="44" style="object-fit:contain;background:#fff;border-radius:3px;border:1px solid var(--line)" src="${local.get(f.id) || fileUrl(f)}">` : ''}<span>${esc(f.name)} <small>${fmtSize(f.size)}</small></span><button type="button" class="del" data-fdel="${f.id}">Remove</button></li>`).join('') + (pendingFiles[q] || []).map((p) => `<li class="${p.error ? 'err' : ''}">${esc(p.name)} ${p.error ? esc(p.error) : '<small>uploading…</small>'}</li>`).join('');
  }
  const pendingFiles = { logo: [], other: [] };
  async function handleFiles(files, q) {
    for (const file of files) {
      const p = { name: file.name, error: '' };
      pendingFiles[q].push(p); renderFiles(q);
      try {
        const f = await upload(file, { kind: 'file', name: file.name, q });
        if (isPic(f)) local.set(f.id, URL.createObjectURL(file));
      } catch (e) { p.error = e.message || 'Upload failed'; renderFiles(q); continue; }
      pendingFiles[q] = pendingFiles[q].filter((x) => x !== p);
    }
    renderFiles(q); refreshBar();
  }
  ['logo', 'other'].forEach((q) => {
    wireDrop(q, 'file', (files) => handleFiles(files, q));
    $(`#list-${q}`).addEventListener('click', async (e) => {
      const d = e.target.closest('[data-fdel]'); if (!d) return;
      const f = S.files.find((x) => x.id === d.dataset.fdel); if (f) { await removeFile(f); renderFiles(q); refreshBar(); }
    });
  });

  // ---------- questions ----------
  // Chrome and Safari have built-in dictation. Firefox does not (or has one that never starts), so it, and anything else without it,
  // uses on-device speech to text instead: see dictate-worker.js. Nothing is uploaded either way.
  const SR_RAW = window.SpeechRecognition || window.webkitSpeechRecognition;
  const SR = SR_RAW && !/Firefox\//.test(navigator.userAgent) ? SR_RAW : null;
  const canLocalDictate = !SR && typeof Worker !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));
  const sectionsEl = $('#sections');
  sectionsEl.innerHTML = window.PC_SECTIONS.map((sec, i) => `
    <details class="sec" data-sec="${sec.id}" ${i === 0 ? 'open' : ''}>
      <summary><span class="sec-t">${esc(sec.title)}</span><span class="sec-c" data-count="${sec.id}">skip</span><span class="sec-p" aria-hidden="true"></span></summary>
      <div class="sec-b">${sec.blurb ? `<p class="sec-blurb">${esc(sec.blurb)}</p>` : ''}${sec.questions.map((q) => `
        <div class="q" data-q="${q.id}">
          <label for="q-${q.id}">${esc(q.label)}${q.help ? `<span class="help">${esc(q.help)}</span>` : ''}</label>
          <textarea id="q-${q.id}" rows="${q.rows || 3}" maxlength="6000" placeholder="${esc(q.example || 'Type, or tap the mic and talk')}"></textarea>
          <button type="button" class="mic" aria-pressed="false" aria-label="Dictate your answer: ${esc(q.label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5a3.2 3.2 0 0 0-3.2 3.2v6.1a3.2 3.2 0 0 0 6.4 0V5.7A3.2 3.2 0 0 0 12 2.5z"/><path d="M5.5 10.8v1a6.5 6.5 0 0 0 13 0v-1"/><path d="M12 18.3v3.2M8.3 21.5h7.4"/></svg></button>
          <div class="interim" aria-live="off"></div>
        </div>`).join('')}</div>
    </details>`).join('');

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
          ta.value = committed; interim.textContent = live; S.answers[q.id] = ta.value; save(); refreshBar();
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
            if (text) { insertText(ta, text); S.answers[q.id] = ta.value; save(); refreshBar(); }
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
  window.PC_SECTIONS.forEach((sec) => sec.questions.forEach((q) => {
    const el = $(`.q[data-q="${q.id}"]`), ta = $('textarea', el);
    ta.value = S.answers[q.id] || '';
    ta.addEventListener('input', () => { S.answers[q.id] = ta.value; save(); refreshBar(); });
    setupMic(el, q);
  }));
  $('#dict-note').textContent = SR ? '' : canLocalDictate ? 'This browser has no built-in dictation, so the mic works on your own device: the first time it fetches a speech model (about 80 MB, once). Your voice is never uploaded.' : 'This browser cannot take dictation, so please type your answers.';

  // ---------- look and feel ----------
  $('#styles').innerHTML = window.PC_STYLES.map((s) => `
    <label class="style"><input type="radio" name="style" value="${s.id}" ${S.prefs.style === s.id ? 'checked' : ''}>
      <div class="pic ${s.id === 'surprise' ? 'surprise' : ''}" ${s.id === 'surprise' ? '' : `style="background-image:url(img/style-${s.id}.jpg)"`}>${s.id === 'surprise' ? '?' : ''}</div>
      <div class="cap"><b>${esc(s.name)}</b><span>${esc(s.mood)}</span>${s.href ? `<a href="${s.href}" target="_blank" rel="noopener">See an example ↗</a>` : ''}</div></label>`).join('');
  $('#styles').addEventListener('change', (e) => { if (e.target.name === 'style') { S.prefs.style = e.target.value; save(); } });
  const chipGroup = (el, items, key) => {
    el.innerHTML = items.map(([id, label]) => `<label class="chip"><input type="checkbox" value="${id}" ${S.prefs[key].includes(id) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('');
    el.addEventListener('change', () => { S.prefs[key] = $$('input:checked', el).map((i) => i.value); save(); });
  };
  chipGroup($('#audience'), window.PC_AUDIENCE, 'audience');
  chipGroup($('#showContact'), window.PC_CONTACT_SHOW, 'showContact');
  [['noPhoto', 'noPhoto'], ['calm', 'calm'], ['bigText', 'bigText']].forEach(([id, key]) => {
    const el = $('#' + id); el.checked = !!S.prefs[key];
    el.addEventListener('change', () => { S.prefs[key] = el.checked; if (key === 'bigText') document.body.classList.toggle('big', el.checked); save(); });
  });
  document.body.classList.toggle('big', !!S.prefs.bigText);
  ['name', 'fullName', 'email'].forEach((id) => { const el = $('#' + id); el.value = S[id] || ''; el.addEventListener('input', () => { S[id] = el.value; el.classList.remove('bad'); save(); }); });

  // ---------- progress ----------
  function refreshBar() {
    const answered = Object.values(S.answers).filter((v) => v && v.trim()).length;
    const photos = S.files.filter((f) => f.kind === 'photo').length, others = S.files.filter((f) => f.kind === 'file').length;
    window.PC_SECTIONS.forEach((sec) => {
      const n = sec.questions.filter((q) => (S.answers[q.id] || '').trim()).length;
      const c = $(`[data-count="${sec.id}"]`); c.textContent = n ? `${n} answered` : 'skip'; c.classList.toggle('has', n > 0);
    });
    const bits = [];
    if (answered) bits.push(`${answered} answered`);
    if (photos) bits.push(`${photos} photo${photos === 1 ? '' : 's'}`);
    if (others) bits.push(`${others} file${others === 1 ? '' : 's'}`);
    const bar = $('#bar'); bar.hidden = !bits.length || !$('#done').hidden; $('#bar-text').textContent = bits.join(' · ');
  }

  // ---------- send ----------
  const form = $('#form'), errEl = $('#err');
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); stopDictation(); errEl.textContent = '';
    const name = $('#name').value.trim(), email = $('#email').value.trim();
    if (!name) { $('#name').classList.add('bad'); $('#name').focus(); errEl.textContent = 'Please tell us what to call you.'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { $('#email').classList.add('bad'); $('#email').focus(); errEl.textContent = 'Please add an email address so we can send you your page.'; return; }
    if (!$('#consent').checked) { errEl.textContent = 'Please tick the box to say you are happy for us to use your answers.'; $('#consent').focus(); return; }
    if (pending.photo.some((p) => !p.error) || pending.work.some((p) => !p.error)) { errEl.textContent = 'Your photos are still uploading. Give them a moment, then send.'; return; }
    const btn = $('#send-btn'); btn.disabled = true; btn.firstChild.textContent = 'Sending… ';
    try {
      await ensureSession();
      const res = await fetch(`${API}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: S.id, token: S.token, name, fullName: $('#fullName').value.trim(), email, consent: true, website: $('#website').value, answers: S.answers, prefs: S.prefs }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
      $('#done-name').textContent = name; $('#done-email').textContent = email;
      form.hidden = true; $('.hero').hidden = true; $('#done').hidden = false; $('#bar').hidden = true;
      $('#done').focus(); window.scrollTo({ top: 0 });
    } catch (e2) { errEl.textContent = e2.message; }
    btn.disabled = false; btn.firstChild.textContent = 'Send it to wiskers ';
  });
  $('#again').addEventListener('click', () => { form.hidden = false; $('.hero').hidden = false; $('#done').hidden = true; refreshBar(); window.scrollTo({ top: $('#send').offsetTop - 20 }); });
  $('#download').addEventListener('click', () => {
    const lines = [`Portfolio creator answers for ${S.name}`, ''];
    window.PC_SECTIONS.forEach((sec) => sec.questions.forEach((q) => { const a = (S.answers[q.id] || '').trim(); if (a) lines.push(q.label, a, ''); }));
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: 'my-answers.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  window.addEventListener('beforeunload', (e) => { if (pending.photo.some((p) => !p.error) || pending.work.some((p) => !p.error)) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- start up: check the saved draft still exists on the server ----------
  (async () => {
    if (S.id && S.token) {
      try {
        const r = await fetch(`${API}/files?id=${S.id}`, { headers: { 'X-Portfolio-Token': S.token } });
        if (r.status === 403) { S.id = S.token = null; S.files = []; save(); }
        else if (r.ok) { S.files = (await r.json()).files || []; save(); }
      } catch { /* offline: show what we have */ }
    }
    ['photo', 'work'].forEach(renderThumbs); renderCv(); renderFiles('logo'); renderFiles('other');
    refreshBar();
  })();
})();
