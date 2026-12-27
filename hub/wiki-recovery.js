'use strict';

function remember(group, page) {
  if (!page?.updatedAt) return;
  const versions = group.wikiVersions || [];
  const saved = versions.filter(p => p.id === page.id).slice(0, 4);
  group.wikiVersions = [page, ...saved, ...versions.filter(p => p.id !== page.id)];
}

function recover(group, pages, input) {
  const trash = group.wikiTrash || [];
  const item = trash.find(p => p.id === input.id);
  if (!item) return [404,'문서가 삭제되었습니다.'];
  if (input.deletedAt !== item.deletedAt) return [409,'휴지통이 변경되었습니다. 다시 열어 주세요.'];
  if (input.action === 'purge') {
    group.wikiVersions = (group.wikiVersions || []).filter(p => p.id !== item.id);
  } else {
    if (pages.length > 100) return [400,'위키마다 문서를 100개까지 만들 수 있습니다.'];
    const { deletedAt, ...page } = item;
    if (!pages.some(p => p.id === page.parent)) page.parent = 'home';
    let i = 1;
    while (pages.some(p => p.title.toLowerCase() === page.title.toLowerCase())) {
      const suffix = ' (' + ++i + ')';
      page.title = item.title.slice(0,80-suffix.length) + suffix;
    }
    page.updatedAt = Math.max(Date.now(), deletedAt + 1);
    group.wiki = (group.wiki || []).concat(page);
  }
  group.wikiTrash = trash.filter(p => p !== item);
  return [200, input.action === 'purge' ? 'home' : item.id];
}

function wikiExtras(group) {
  return {
    trash:(group.wikiTrash || []).map(({id,title,deletedAt}) => ({id,title,deletedAt})),
    historyIds:[...new Set((group.wikiVersions || []).map(p => p.id))]
  };
}

module.exports = { remember, recover, wikiExtras };
