/* Responses viewer for the portfolio creator. wiskers owners only: it needs the admin key (a Worker secret). */
(() => {
  'use strict';
  const API = '/api/portfolio/admin', app = document.getElementById('app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (t) => t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  let key = sessionStorage.getItem('pc-admin-key') || '';
  const labels = {};
  (window.PC_SECTIONS || []).forEach((s) => s.questions.forEach((q) => { labels[q.id] = q.label; }));

  async function api(path, opts = {}) {
    const res = await fetch(`${API}/${path}`, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${key}` } });
    if (res.status === 401) { sessionStorage.removeItem('pc-admin-key'); key = ''; throw new Error('wrong key'); }
    return res;
  }
  const json = async (path, opts) => { const r = await api(path, opts); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; };

  function lock(msg = '') {
    app.innerHTML = `<form class="lock"><h2>Responses</h2><p class="step-p">Enter the admin key.</p>
      <input type="password" id="k" autocomplete="current-password" placeholder="Admin key" autofocus>
      <p class="err">${esc(msg)}</p><button class="send" type="submit">Open</button></form>`;
    app.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); key = app.querySelector('#k').value.trim(); sessionStorage.setItem('pc-admin-key', key); list(); });
  }

  async function list() {
    if (!key) return lock();
    let data;
    try { data = await json('list'); } catch (e) { return lock(e.message === 'wrong key' ? 'That key did not work.' : e.message); }
    const items = data.items;
    app.innerHTML = `<h2 style="margin:30px 0 6px">Responses <small class="meta">${items.length}</small></h2>
      <p class="step-p">Newest first. Drafts are people who uploaded something but did not press send.</p>
      <table><thead><tr><th>Who</th><th>Status</th><th>Sent</th><th>Last added to</th><th>Answers</th><th>Photos</th><th>CV</th></tr></thead><tbody>
      ${items.map((i) => `<tr class="row" data-id="${i.id}"><td><b>${esc(i.name || '(no name yet)')}</b><br><span class="meta">${esc(i.email || '')}</span></td><td><span class="pill ${i.status}">${i.status}</span></td><td class="meta">${when(i.submitted_at || i.created_at)}</td><td class="meta">${i.submitted_at && i.updated_at > i.submitted_at ? when(i.updated_at) : ''}</td><td>${i.answerCount}</td><td>${i.photos}</td><td>${i.cvs}</td></tr>`).join('') || '<tr><td colspan="7">Nothing yet.</td></tr>'}
      </tbody></table>
      <div id="stats"></div>`;
    app.querySelectorAll('tr.row').forEach((r) => r.addEventListener('click', () => detail(r.dataset.id)));
    stats();
  }

  // Where visitors stop (how many reached each screen, last 14 days, counts only) and how much of the daily CV-reading budget was used.
  const STEP_ORDER = [['landed', 'Opened the form'], ['you', 'Reached: who you are'], ['stuff', 'Reached: your stuff'], ['found', 'Saw: what we found in the CV'], ['look', 'Reached: style'], ['send', 'Reached: send'], ['sent', 'Sent'], ['resumed', 'Came back by link'], ['r_story', 'Round: story'], ['r_work', 'Round: work and study'], ['r_proof', 'Round: proof'], ['r_life', 'Round: off duty'], ['r_links', 'Round: links and page']];
  async function stats() {
    const box = document.getElementById('stats'); if (!box) return;
    try {
      const s = await json('stats');
      const total = {}; s.steps.forEach((r) => { total[r.step] = (total[r.step] || 0) + r.n; });
      const base = total.landed || 0;
      const rows = STEP_ORDER.filter(([k]) => total[k]).map(([k, label]) => `<tr><td>${esc(label)}</td><td>${total[k]}</td><td class="meta">${base && k !== 'landed' ? Math.round((100 * total[k]) / base) + '%' : ''}</td></tr>`).join('');
      const today = new Date().toISOString().slice(0, 10), used = (s.ai.find((r) => r.day === today) || {}).neurons || 0;
      box.innerHTML = `<h3 style="margin:34px 0 6px">Where people stop <small class="meta">last 14 days, counts only</small></h3>
        <table><thead><tr><th>Step</th><th>Visitors</th><th>Of those who opened it</th></tr></thead><tbody>${rows || '<tr><td colspan="3">No visits counted yet.</td></tr>'}</tbody></table>
        <h3 style="margin:26px 0 6px">CV reading <small class="meta">${s.cv ? 'on' : 'off'}</small></h3>
        <p class="step-p">${s.cv ? `Used today: <b>${Math.round(used)}</b> of ${s.budget} neurons (the share of the free daily allowance reserved for CVs; Parley uses the rest).` : 'Switched off. The form asks the questions by hand.'}</p>`;
    } catch { box.innerHTML = ''; }
  }

  async function blobUrl(id, f) { const r = await api(`file?id=${id}&f=${f.id}`); return URL.createObjectURL(await r.blob()); }

  async function detail(id) {
    const { submission: s, files } = await json(`get?id=${id}`);
    const sections = (window.PC_SECTIONS || []).map((sec) => ({ title: sec.title, qs: sec.questions.filter((q) => s.answers[q.id]) })).filter((x) => x.qs.length);
    const other = Object.keys(s.answers).filter((k) => !labels[k]);
    const md = [`# ${s.name}${s.full_name ? ` (${s.full_name})` : ''}`, `Email: ${s.email}`, '', ...Object.entries(s.answers).map(([k, v]) => `## ${labels[k] || k}\n${v}\n`), '', '## Preferences', '```json', JSON.stringify(s.prefs, null, 2), '```'].join('\n');
    app.innerHTML = `<p class="bk"><button class="link" id="back">← All responses</button></p>
      <h2>${esc(s.name || '(no name)')} ${s.full_name ? `<small class="meta">${esc(s.full_name)}</small>` : ''}</h2>
      <p class="meta">${esc(s.email || '')} · started ${when(s.created_at)} · sent ${when(s.submitted_at) || 'not yet'} · id ${esc(s.id)}</p>
      <div class="acts">
        <select id="status">${['draft', 'new', 'reviewing', 'built', 'sent', 'archived'].map((x) => `<option ${x === s.status ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <button class="ghost" id="save">Save status and notes</button>
        <button class="ghost" id="copy">Copy everything as text</button>
        <button class="ghost" id="json">Download JSON</button>
        <button class="ghost danger" id="del">Delete this person's data</button>
      </div>
      <textarea class="n" id="notes" placeholder="Notes for us">${esc(s.notes || '')}</textarea>
      <h3 style="margin-top:28px">Preferences</h3>
      <p class="meta">${esc(JSON.stringify(s.prefs))}</p>
      <h3 style="margin-top:28px">Photos</h3><div class="gal" id="gal-photo"></div>
      <h3>Pictures of their work</h3><div class="gal" id="gal-work"></div>
      <h3>CV</h3><ul class="filelist" id="cvs"></ul>
      <h3>Logos</h3><ul class="filelist" id="logos"></ul>
      <h3>Other files</h3><ul class="filelist" id="others"></ul>
      <h3 style="margin-top:28px">Answers</h3>
      ${sections.map((x) => `<h4 class="meta" style="text-transform:uppercase;margin:22px 0 8px">${esc(x.title)}</h4><dl class="qa">${x.qs.map((q) => `<dt>${esc(q.label)}</dt><dd>${esc(s.answers[q.id])}</dd>`).join('')}</dl>`).join('') || '<p>No written answers.</p>'}
      ${other.length ? `<h4>Other</h4><dl class="qa">${other.map((k) => `<dt>${esc(k)}</dt><dd>${esc(s.answers[k])}</dd>`).join('')}</dl>` : ''}`;
    app.querySelector('#back').addEventListener('click', list);
    app.querySelector('#save').addEventListener('click', async () => { await json('update', { method: 'POST', body: JSON.stringify({ id, status: app.querySelector('#status').value, notes: app.querySelector('#notes').value }) }); alert('Saved'); });
    app.querySelector('#copy').addEventListener('click', async () => { await navigator.clipboard.writeText(md); alert('Copied'); });
    app.querySelector('#json').addEventListener('click', () => { const url = URL.createObjectURL(new Blob([JSON.stringify({ submission: s, files }, null, 2)], { type: 'application/json' })); Object.assign(document.createElement('a'), { href: url, download: `portfolio-${s.id}.json` }).click(); });
    app.querySelector('#del').addEventListener('click', async () => { if (confirm(`Delete everything for ${s.name || s.id}? This cannot be undone.`)) { await json(`delete?id=${id}`, { method: 'DELETE' }); list(); } });
    for (const f of files) {
      const url = await blobUrl(id, f);
      if (f.kind === 'photo' || f.kind === 'work') app.querySelector(`#gal-${f.kind}`).insertAdjacentHTML('beforeend', `<a href="${url}" target="_blank" title="${esc(f.name)}"><img src="${url}" alt="${esc(f.name)}"></a>`);
      else if (f.kind === 'file') {
        // never open an uploaded SVG in a tab: show it as an image and offer a download
        const pic = /^image\/(png|jpeg|webp|gif|svg\+xml)/.test(f.mime);
        app.querySelector(f.q === 'logo' ? '#logos' : '#others').insertAdjacentHTML('beforeend', `<li>${pic ? `<img alt="" width="56" height="56" style="object-fit:contain;background:#fff;border:1px solid var(--line);border-radius:3px" src="${url}">` : ''}<a href="${url}" download="${esc(f.name)}">${esc(f.name)}</a> <small>${Math.round(f.size / 1000)} KB · ${esc(f.mime)}</small></li>`);
      }
      else if (f.kind === 'cv') app.querySelector('#cvs').insertAdjacentHTML('beforeend', `<li><a href="${url}" download="${esc(f.name)}">${esc(f.name)}</a> <small>${Math.round(f.size / 1000)} KB</small></li>`);
    }
  }
  list();
})();
