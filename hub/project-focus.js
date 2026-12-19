'use strict';

const aliases = {
  폴더: 'folder workspace', 스케줄: 'schedule', 예약: 'schedule', 세션: 'session', 터미널: 'term',
  프로젝트: 'project', 작업: 'task', 병렬: 'parallel concurrency', 병합: 'merge integration', 검토: 'review',
  검증: 'check test', 자동: 'auto', 설계: 'plan', 계획: 'plan', 설정: 'config settings', 화면: 'public ui',
  대화: 'chat', 알림: 'notification', 검색: 'search filter', 데스크톱: 'desktop', 인증: 'auth',
  로그인: 'login', 계정: 'account', 결제: 'payment', 파일: 'file', 서버: 'server',
};

function keywords(input) {
  const extra = Object.keys(aliases).filter(k => input.includes(k)).flatMap(k => aliases[k].split(' '));
  const terms = input.toLowerCase().match(/[a-z][a-z0-9]{1,35}|[가-힣]{2,16}/g) || [];
  return [...new Set([...extra, ...terms.filter(t => !/^(?:the|and|for|with|from|this|please|add|js|ts|수정|구현|해주세요)$/.test(t))])].slice(0, 20);
}

function rank(files, words, hits, nodes) {
  const byPath = new Map(nodes.map(node => [node.relPath, node]));
  const rows = files.map(file => {
    const name = file.toLowerCase();
    const node = byPath.get(file);
    const base = name.split('/').at(-1);
    const relevance = words.reduce((n, word) => n + (base.includes(word) ? (word.length > 3 ? 8 : 3)
      : name.includes(word) ? 1 : 0), hits.has(file) ? 2 : 0);
    const central = (node?.imports?.length || 0) + (node?.importedBy?.length || 0);
    const primary = words.some(w => base.split('.')[0] === w || base.split('.')[0] === w + 's');
    const entry = /(?:^|\/)(?:server|main|index|app|routes|package|cargo)\.\w+$/.test(name);
    const test = /(?:^|[./_-])(?:tests?|spec|__tests__)(?:[./_-]|$)/.test(name);
    const shared = entry || node?.importedBy?.length >= 3 || /^routes[-.]/.test(base);
    const weight = relevance ? Math.min(central, 8) + (primary ? 6 : 0) : 0;
    return { file, relevance, test, shared, central, primary, score: relevance + weight + (shared ? 3 : 0) };
  }).sort((a,b) => b.score - a.score || a.file.length - b.file.length || a.file.localeCompare(b.file));
  const pick = (fn, count) => rows.filter(fn).slice(0, count);
  const perTopic = words.slice(0, 10).flatMap(w => pick(r => !r.test && r.file.toLowerCase().includes(w), 2));
  return [...new Set([...perTopic, ...pick(r => !r.test && r.relevance, 14), ...pick(r => r.test && r.relevance, 6),
    ...pick(r => !r.test && r.relevance && (r.primary || r.central >= 4), 10),
    ...pick(r => r.shared, 8), ...pick(r => /(?:^|\/)(?:main|server|cargo)\./i.test(r.file), 5), ...rows.slice(0, 10)])]
    .map(r => (r.test ? 'test ' : r.shared ? 'entry/shared ' : '') + r.file);
}

module.exports = { keywords, rank };
