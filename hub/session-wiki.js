'use strict';

const { remember, recover } = require('./wiki-recovery');
const { randomUUID } = require('node:crypto');

function pagesOf(group) {
  return [{id:'home', title:'시작 문서', format:group.noteFormat || 'markdown', body:group.note || '', updatedAt:group.noteAt || 0},
    ...(group.wiki || [])];
}

function editPage(group, input) {
  const pages = pagesOf(group);
  if (['restore','purge'].includes(input?.action)) return recover(group, pages, input);
  const page = pages.find(p => p.id === input?.id);
  if (!input || !['save','delete'].includes(input.action)) return [400,'요청을 확인해 주세요.'];
  if (input.id && !page) return [404,'문서가 삭제되었습니다.'];
  if (page && page.updatedAt !== input.updatedAt) return [409,'다른 곳에서 문서를 수정했습니다. 작성한 내용을 복사한 뒤 다시 열어 주세요.'];
  if (input.action === 'delete') {
    if (!page || page.id === 'home') return [400,'시작 문서는 삭제할 수 없습니다.'];
    if (pages.some(p => p.parent === page.id)) return [409,'하위 문서를 먼저 이동하거나 삭제하세요.'];
    const deletedAt = Math.max(Date.now(),page.updatedAt + 1);
    group.wikiTrash = [{...page, deletedAt}, ...(group.wikiTrash || [])];
    group.wiki = group.wiki.filter(p => p.id !== page.id);
    return [200,page.parent];
  }
  const {body, parent, format = page?.format || 'markdown'} = input;
  if (!['markdown','html'].includes(format)) return [400,'요청을 확인해 주세요.'];
  if (typeof body !== 'string' || body.length > 20000 || body.includes('\0')) {
    return [400,'문서 본문은 20,000자 이내로 입력하세요.'];
  }
  const updatedAt = Math.max(Date.now(), (page?.updatedAt || 0) + 1);
  if (page?.id === 'home') {
    remember(group, page);
    group.noteFormat = format;
    group.note = body.trim() ? body : '';
    group.noteAt = updatedAt;
    return [200,'home'];
  }
  const title = typeof input.title === 'string' && input.title.trim();
  if (!title || title.length > 80 || /[\[\]\x00-\x1f]/.test(title)) return [400,'제목은 대괄호 없이 80자 이내로 입력하세요.'];
  if (pages.some(p => p !== page && p.title.toLowerCase() === title.toLowerCase())) return [409,'같은 제목의 문서가 있습니다.'];
  if (!page && pages.length > 100) return [400,'위키마다 문서를 100개까지 만들 수 있습니다.'];
  const ancestors = new Set([page?.id]);
  let key = parent;
  while (key !== 'home') {
    const node = pages.find(p => p.id === key);
    if (!node || ancestors.has(key)) return [400,'상위 문서를 다시 선택하세요.'];
    ancestors.add(key);
    key = node.parent;
  }
  remember(group, page);
  const next = {format, id:page?.id || randomUUID(), title, body, parent, updatedAt};
  group.wiki = (group.wiki || []).filter(p => p !== page).concat(next);
  return [200,next.id];
}

module.exports = { pagesOf, editPage };
