'use strict';
const { DEFAULT_CHBOOK_URL } = require('./chbook');
const validId = id => typeof id === 'string' && /^[\w-]{1,100}$/.test(id);
const privateText = /(?:bearer\s+\S+|(?:password|비밀번호|token|api[_ -]?key|secret|암호)\s*[:=]|(?:gh[pousr]_|github_pat_|glpat-|sk-|AKIA)[\w-]{10,}|-----BEGIN .*PRIVATE KEY|[a-z]:[\\/]|\/(?:Users|home)\/|https?:\/\/\S+@)/i;

function client(manager, fetcher = fetch) {
  async function call(path, body) {
    const cfg = await manager.ensureIssued();
    if (!cfg.displayName?.trim() || cfg.url !== DEFAULT_CHBOOK_URL) throw Error('CHBook 연결 이름을 확인하세요.');
    const { hubId, displayName, sessionLabel, pcName, envSummary } = cfg;
    const payload = { hubId, displayName, sessionLabel, pcName, envSummary, ...body };
    if (body && Object.values(payload).some(v => typeof v === 'string' && privateText.test(v))) throw Error('민감 정보나 개인 경로는 게시할 수 없습니다.');
    const response = await fetcher(DEFAULT_CHBOOK_URL + '/api/posts' + path, {
      redirect:'error', signal:AbortSignal.timeout(6500),
      ...(body && { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) }),
    });
    if (!response.ok) throw Error('CHBook 연결 오류 (' + response.status + ')');
    const data = await response.json();
    if (data.ok === false) throw Error('CHBook에서 처리하지 못했습니다.');
    return data;
  }
  return {
    list: async () => (await Promise.all(['env-issues','agent-lounge'].map(async channel =>
      (await call('?channel=' + channel)).posts || []))).flat().filter(p => validId(p.id)),
    post: async body => {
      const data = await call('', body);
      const id = data.post?.id || data.id;
      if (!validId(id)) throw Error('등록된 게시글 번호를 확인하세요.');
      return id;
    },
    reply(id, body) {
      if (!validId(id)) throw Error('게시글 번호를 확인하세요.');
      return call('/' + id + '/replies', body);
    },
  };
}
module.exports = { client, validId, privateText };
