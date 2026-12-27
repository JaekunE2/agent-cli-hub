import {safeHTML} from './wiki-tools.js';

export function lineage(page, pages) {
  const path = [];
  for (let p = page; p && !path.includes(p); p = pages.find(x => x.id === p.parent)) path.unshift(p);
  return path;
}

export function pageLink(p, attrs = '') {
  return `<button type="button" class="ghost" data-page="${esc(p.id)}" ${attrs}>${esc(p.title)}</button>`;
}

export function indexHTML(pages, current, query, matches) {
  const key = query.trim().toLowerCase();
  const rows = [];
  function visit(p, depth) {
    const active = p.id === current ? 'aria-current="page"' : '';
    rows.push(pageLink(p, `${active} style="--level:${Math.min(depth, 6)}"`));
    if (!key) for (const child of pages) if (child.parent === p.id) visit(child, depth + 1);
  }
  if (!key) visit(pages[0], 0);
  else for (const p of pages) {
    if (p.title.toLowerCase().includes(key) || matches?.includes(p.id) || p.body?.toLowerCase().includes(key)) visit(p, 0);
  }
  return rows.join('') || '<p class="ums">검색 결과가 없습니다.</p>';
}

export function renderArticle(article, body, pages, current) {
  if (current.format === 'html') article.replaceChildren(safeHTML(body));
  else article.innerHTML = md(body);
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (!walker.currentNode.parentElement.closest('pre,code,a,button')) nodes.push(walker.currentNode);
  }
  for (const node of nodes) {
    const text = node.data;
    let start = 0;
    const parts = [];
    for (const match of text.matchAll(/\[\[([^\[\]\n]{1,80})\]\]/g)) {
      const name = match[1].trim();
      if (!name) continue;
      const target = pages.find(p => p.title.toLowerCase() === name.toLowerCase());
      const link = document.createElement('button');
      link.className = 'ghost wiki-link';
      if (target) link.dataset.page = target.id;
      else link.dataset.create = name;
      link.textContent = target ? name : '+ ' + name;
      parts.push(text.slice(start, match.index), link);
      start = match.index + match[0].length;
    }
    if (parts.length) node.replaceWith(...parts, text.slice(start));
  }
  const children = pages.filter(p => p.parent === current.id);
  const refs = pages.filter(p => current.refs ? current.refs.includes(p.id) : p !== current && p.body?.toLowerCase().includes('[['+current.title.toLowerCase()+']]'));
  for (const [name, list] of [['하위 문서',children],['이 문서를 참조한 문서',refs]]) {
    if (list.length) article.insertAdjacentHTML('beforeend', `<section class="wiki-related"><strong>${name}</strong>${list.map(p => pageLink(p)).join('')}</section>`);
  }
}
