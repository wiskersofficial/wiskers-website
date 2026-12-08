// Renders the shared stack data (stack-data.json) into the "How we build" and "Use cases" pages at build time.
// One data file feeds both pages, so the pipeline, the use cases and the links between them cannot drift apart.
// The pages are complete without JavaScript; src/stack/stack.js only adds the choosing and filtering.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dataPath = resolve(import.meta.dirname, 'stack-data.json');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n) => String(n).padStart(2, '0');
const external = (href) => /^https?:\/\//.test(href);

function exampleLinks(c) {
  if (!c.examples.length) return '<span class="uc-soon">Example in progress</span>';
  return c.examples
    .map((e) => `<a class="uc-ex-link" href="${esc(e.href)}"${external(e.href) ? ' target="_blank" rel="noopener"' : ''}>${esc(e.label)} <span aria-hidden="true">↗</span></a>`)
    .join('');
}

function renderCases(data) {
  return data.cases
    .map((c, i) => `
      <article class="uc-case" id="${c.id}" data-uc-case data-learns="${c.learns.join(' ')}">
        <div class="uc-meta"><span class="uc-no" aria-hidden="true">${pad(i + 1)}</span><span class="uc-tag">${esc(c.tag)}</span></div>
        <div class="uc-main">
          <h3 data-glyph-wave>${esc(c.name)}</h3>
          <p class="uc-line">${esc(c.line)}</p>
          <p class="uc-ex">${exampleLinks(c)}</p>
        </div>
        <dl class="uc-facts">
          <div><dt>What they do</dt><dd>${esc(c.buyer)}</dd></div>
          <div><dt>What you learn</dt><dd>${esc(c.learn)}</dd></div>
        </dl>
        <a class="uc-path" href="/how-we-build/?case=${c.id}#pipeline" aria-label="See how we would build ${esc(c.name)}">
          <span class="uc-dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
          <span class="uc-path-text">How we’d build this <span aria-hidden="true">↗</span></span>
        </a>
      </article>`)
    .join('\n');
}

function renderStages(data) {
  return `<ol class="sk-stages">${data.stages
    .map((s, i) => `
      <li class="sk-stage" data-sk-stage="${s.id}">
        <span class="sk-no" aria-hidden="true">${pad(i + 1)}</span>
        <div class="sk-stage-body">
          <h3 data-glyph-wave>${esc(s.name)}</h3>
          <p class="sk-do">${esc(s.do)}</p>
          <p class="sk-see"><b>You get</b> ${esc(s.see)}</p>
          <p class="sk-case" data-sk-case hidden></p>
        </div>
      </li>`)
    .join('')}</ol>`;
}

function renderParts(data) {
  return `<div class="sk-parts">${data.parts
    .map((p, i) => `
      <article><span class="sk-tag">Part ${i + 1}</span><h3>${esc(p.name)}</h3><p>${esc(p.text)}</p></article>`)
    .join('')}</div>`;
}

function renderRail(data) {
  return `<ul class="sk-rail">${data.cases
    .map((c, i) => `
      <li><a href="/use-cases/#${c.id}"><span class="sk-rail-no" aria-hidden="true">${pad(i + 1)}</span><b>${esc(c.name)}</b><em>${esc(c.line)}</em><i aria-hidden="true">↗</i></a></li>`)
    .join('')}</ul>`;
}

export function stackPages() {
  return {
    name: 'wiskers-stack-pages',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!html.includes('<!--stack:')) return html;
        const data = JSON.parse(readFileSync(dataPath, 'utf8'));
        const json = JSON.stringify(data).replace(/</g, '\\u003c');
        return html
          .replace('<!--stack:data-->', `<script type="application/json" id="stack-data">${json}</script>`)
          .replace('<!--stack:cases-->', renderCases(data))
          .replace('<!--stack:stages-->', renderStages(data))
          .replace('<!--stack:parts-->', renderParts(data))
          .replace('<!--stack:rail-->', renderRail(data));
      },
    },
    configureServer(server) {
      server.watcher.add(dataPath);
      server.watcher.on('change', (f) => { if (f === dataPath) server.ws.send({ type: 'full-reload' }); });
    },
  };
}
