'use strict';

const { createHash } = require('node:crypto');
const { escape, collectGraph, renderMatrix } = require('./floorplan-diagram-matrix');

const tokens = `
  --paper:#f5f5f3;--surface:#fff;--ink:#1e2430;--muted:#4b5669;--accent:#b24924;--edge:#2856a3;
  color-scheme:light dark;color:var(--ink);background:var(--paper);font:16px system-ui,sans-serif;
`;
const dark = `
  --paper:#12161f;--surface:#1a1f2b;--ink:#f1f3f7;--muted:#b6bfce;--accent:#f08a59;--edge:#77a4e6;
`;

function renderFloorplanDiagram(floorplan, { title, commit, dirty, locale, scannedAt }) {
  const en = locale === 'en';
  const names = en
    ? { ui: 'UI', api: 'API', service: 'Core', data: 'Data', test: 'Tests', config: 'Config' }
    : { ui: '화면 UI', api: '서버 API', service: '코어', data: '데이터', test: '테스트', config: '설정·문서' };
  const label = en ? {
    architecture: 'Architecture overview', connected: 'Rows link to columns. Select a count to see its file connections.',
    isolated: 'No local connections were found within the scan scope.', axes: 'From ↓ / To →',
    files: 'Files', scanned: 'Scanned files', links: 'Detected links', fit: 'Fit', zoom: 'Zoom in',
    evidence: 'Source evidence', open: 'Open source',
    baseline: 'Base commit · working tree changes included', revision: 'Source commit', date: 'Scanned at',
  } : {
    architecture: '아키텍처 개요', connected: '세로의 출발 레이어에서 가로의 대상 레이어로 연결됩니다. 숫자를 누르면 파일별 연결이 열립니다.',
    isolated: '스캔 범위에서 확인된 로컬 연결이 없습니다.', axes: '출발 ↓ / 대상 →',
    files: '파일', scanned: '스캔한 파일', links: '탐지된 연결', fit: '화면에 맞춤', zoom: '확대',
    evidence: '코드 근거', open: '원본 코드 열기',
    baseline: '기준 커밋 · 작업 폴더 변경 포함', revision: '소스 커밋', date: '스캔 시각',
  };
  const graph = collectGraph(floorplan, names);
  const evidence = new Map([...graph.nodes].map(([key, { node }]) => {
    const id = 'node-' + createHash('sha256').update(node.relPath).digest('hex').slice(0, 16);
    const api = (node.endpoints || []).slice(0, 3).map(row => ({ text: `${row.method} ${row.path}`, line: row.line }));
    const calls = (node.calls || []).slice(0, 3).map(row => ({ text: row.path, line: row.line }));
    return [key, { id, path: node.relPath, line: Number(api[0]?.line || calls[0]?.line) || 1, details: [...api, ...calls] }];
  }));
  const fileLink = key => {
    const item = evidence.get(key);
    return `<a href="#proof-${item.id}"><code>${escape(item.path)}</code></a>`;
  };
  const connections = [...graph.pairs].map(([id, { from, to, links }]) =>
    `<details id="${id}"><summary>${names[from]} → ${names[to]} · ${links.length}</summary>
<ul>${links.map(edge => `<li>${fileLink(edge.from)} → ${fileLink(edge.to)} <span class="muted">(${escape(edge.label || edge.kind)})</span></li>`).join('')}</ul></details>`
  ).join('');
  const files = graph.groups.map(([group, members]) =>
    `<details id="files-${group}"><summary>${names[group]} · ${label.files} ${members.length}</summary>
${members.map(({ id }) => {
    const item = evidence.get(id);
    return `<section id="proof-${item.id}"><code>${escape(item.path)}:${item.line}</code> <button type="button" data-source="${item.id}" hidden>${label.open}</button>
${item.details.length ? `<ul>${item.details.map(row => `<li><code>${escape(row.text)} · L${escape(row.line)}</code></li>`).join('')}</ul>` : ''}</section>`;
  }).join('')}</details>`
  ).join('');
  const svg = renderMatrix(graph, names, label, title, `
svg{${tokens}}@media(prefers-color-scheme:dark){svg{${dark}}}
text{fill:var(--ink);font-size:16px}.muted{fill:var(--muted);font-size:14px}
.cell{fill:var(--surface);stroke:var(--muted);stroke-opacity:.35}.linked{stroke:var(--edge);stroke-opacity:1}
a text{font-weight:650}a:hover .cell,a:focus .cell{stroke:var(--accent);stroke-width:2}
a:hover text,a:focus text{text-decoration:underline}`);
  const scanned = new Date(scannedAt).toISOString();
  const totalLinks = [...graph.pairs.values()].reduce((sum, pair) => sum + pair.links.length, 0);
  const html = `<!doctype html><html lang="${en ? 'en' : 'ko'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} · ${label.architecture}</title>
<style>
:root{${tokens}}@media(prefers-color-scheme:dark){:root{${dark}}}
*{box-sizing:border-box}body{margin:0 auto;max-width:960px;padding:clamp(12px,3vw,32px)}h1{overflow-wrap:anywhere;margin:0}header p,.muted{color:var(--muted);margin:6px 0;overflow-wrap:anywhere}
nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 8px}button{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--muted);border-radius:5px;min-height:32px;cursor:pointer}button[aria-pressed=true]{border-color:var(--accent);font-weight:650}
.viewport{overflow:auto;border:1px solid var(--muted);border-radius:8px}.viewport>svg{max-width:100%;height:auto;display:block;margin-inline:auto}.viewport.zoom>svg{max-width:none;width:max(820px,140%);margin:0}
details,section{overflow-wrap:anywhere;border-top:1px solid var(--muted);padding:10px 0}summary{font-weight:650;cursor:pointer}section:first-of-type{margin-top:10px}
:target{scroll-margin-block:12px}section:target,details:target>summary,:focus-visible{outline:2px solid var(--accent);outline-offset:2px}ul{padding-inline-start:22px}a{color:var(--edge)}
</style></head><body><header><h1>${escape(title)} · ${label.architecture}</h1>
<p>${label.scanned} ${floorplan.stats.files} · ${label.links} ${totalLinks} · ${label.date} <time datetime="${scanned}">${scanned}</time>${commit ? ` · ${dirty ? label.baseline : label.revision} <code>${escape(commit)}</code>` : ''}</p>
<p>${totalLinks ? label.connected : label.isolated}</p></header>
<nav><button type="button" data-fit disabled aria-pressed="true">${label.fit}</button><button type="button" data-zoom disabled aria-pressed="false">${label.zoom}</button></nav><div class="viewport" tabindex="0">${svg}</div>
${connections ? `<h2>${label.links}</h2>${connections}` : ''}
<h2>${label.evidence}</h2>
${files}
<script>
const fit=document.querySelector('[data-fit]'),zoom=document.querySelector('[data-zoom]'),view=document.querySelector('.viewport');
for(const button of [fit,zoom]){
 button.addEventListener('click',()=>{
  const active=button===zoom;view.classList.toggle('zoom',active);if(!active)view.scrollLeft=0;
  fit.setAttribute('aria-pressed',!active);zoom.setAttribute('aria-pressed',active);
 });
 button.disabled=false;
}
document.addEventListener('click',event=>{
 const href=event.target.closest('a')?.getAttribute('href');
 if(!href?.startsWith('#'))return;
 const details=document.getElementById(href.slice(1))?.closest('details');
 if(details)details.open=true;
});
if(parent!==window) for(const button of document.querySelectorAll('[data-source]')){
 button.hidden=false;
 button.addEventListener('click',()=>parent.postMessage({type:'hub-diagram-source',node:button.dataset.source},'*'));
}
</script></body></html>`;
  return { html, svg, evidence: [...evidence.values()] };
}

module.exports = { renderFloorplanDiagram };
