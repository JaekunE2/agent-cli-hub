'use strict';
const { pagesOf } = require('./session-wiki');
const { wikiExtras } = require('./wiki-recovery');

// The group file cache reuses the wiki array until a write replaces it.
const indexes = new WeakMap();
function backlinks(group, pages, page) {
  const key = group.wiki || group;
  let index = indexes.get(key);
  if (!index || index.home !== group.note) {
    const links = new Map();
    for (const p of pages) {
      const storage=require('./project-wiki-pages');
      const refs=storage.index.get(p)?.links ?? storage.describe(p.body).links;
      for (const title of refs) {
        if (!links.has(title)) links.set(title, new Set());
        links.get(title).add(p.id);
      }
    }
    index = { home:group.note, links };
    indexes.set(key, index);
  }
  return [...(index.links.get(page.title.toLowerCase()) || [])].filter(id => id !== page.id);
}

module.exports = function wikiQuery(group, params, selected) {
  const pages = pagesOf(group);
  const view = params.get('view');
  if (view === 'search') {
    const q = (params.get('q') || '').trim().toLowerCase();
    const matches = q ? pages.filter(p => p.body.toLowerCase().includes(q)).map(p => p.id) : [];
    return { ok:true, matches };
  }
  if (view === 'page' || view === 'index') {
    const current = pages.find(p => p.id === (view === 'page' ? params.get('page') : selected));
    if (!current) return { ok:false, error:'문서가 삭제되었습니다.' };
    const page = { ...current, refs:backlinks(group, pages, current) };
    if (view === 'page') return { ok:true, page };
    return { ok:true, selected, ...wikiExtras(group),
      pages:pages.map(p => p.id === selected ? page :
        Object.fromEntries(Object.keys(p).filter(k=>k!=='body').map(k=>[k,p[k]]))) };
  }
  return { ok:true, pages, selected, ...wikiExtras(group) };
};
