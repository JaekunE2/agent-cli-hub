'use strict';

const path = require('node:path');
const { redactSecrets } = require('./ai-delegation');

const uuid = /\b(?:chat-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b/gi;
const str = { type: 'string' }, int = { type: 'integer' };
const schema = (properties, required = []) => ({ type: 'object', properties, required });

function requestedHubSession(text = '') {
  const ids = new Set((text.match(uuid) || []).map(id => id.toLowerCase()));
  const topic = /세션|대화|기록|\bsession\b|\btranscript\b|\bhub_log\b/i;
  const action = /읽|조회|찾|확인|요약|참조|이어서|이어\s*하|복원|무슨\s*작업|\bread\b|\bfind\b|look\s*up|\breview\b|\bsummari[sz]e\b|\bcontinue\b|\bhub_log\b/i;
  return ids.size === 1 && topic.test(text) && action.test(text) ? [...ids][0] : '';
}

function localSessionTools(hub, chat, requestText, signal) {
  if (!hub?.port || !hub.token) return {};
  const explicit = new Set((requestText?.match(uuid) || []).map(id => id.toLowerCase()));
  const discovered = new Set();
  const sameWorkspace = cwd => typeof cwd === 'string' && path.isAbsolute(cwd) && !path.relative(chat.cwd, cwd);
  const sessionId = value => typeof value === 'string' && value.match(uuid)?.[0] === value ? value.toLowerCase() : '';

  async function get(route, params) {
    const url = `http://127.0.0.1:${hub.port}/api/${route}?` + new URLSearchParams(params);
    const response = await fetch(url, { headers: { 'x-token': hub.token }, redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
    if (!response.ok) { await response.body?.cancel(); throw new Error('The Hub session record is unavailable'); }
    return response.json();
  }

  function summarize(rows, includeHits) {
    return (rows || []).filter(row => sameWorkspace(row.cwd) && sessionId(row.sessionId) && row.sessionId !== chat.id)
      .slice(0, 12).map(row => {
        const id = sessionId(row.sessionId);
        discovered.add(id);
        return { id, agent: row.agent, title: redactSecrets(row.title || '').slice(0, 140),
          ...(includeHits ? { messageIndices: (row.hits || []).map(hit => hit.i).slice(0, 5) } : {}) };
      });
  }

  return {
    hub_status: [async () => summarize((await get('recent', { n: 160 })).sessions),
      'List recent Hub sessions in the selected workspace.', schema({})],
    hub_search: [async ({ query }) => {
      if (typeof query !== 'string' || !query.trim() || query.length > 240) throw new Error('Enter a Hub search query of up to 240 characters');
      const results = await get('search', { q: query.trim(), cwd: chat.cwd, screens: '0' });
      return { ready: results.ready, sessions: summarize(results.sessions, true) };
    }, 'Search Hub conversations in the selected workspace. Use returned message indices with hub_log.', schema({ query: str }, ['query'])],
    hub_log: [async ({ id: value, at, count }) => {
      const id = sessionId(value);
      if (id && id === chat.id) {
        throw Object.assign(new Error('The current conversation is already in context. Use hub_log for other sessions.'), { code: 'TOOL_ARGUMENTS' });
      }
      if (!id || hub.projects?.hidden().has(id) || (!explicit.has(id) && !discovered.has(id))) {
        throw new Error('Use a session ID from the user request or find it with hub_search in this workspace');
      }
      const countSafe = Number.isSafeInteger(count) ? Math.min(12, Math.max(1, count)) : 8;
      const anchor = Number.isSafeInteger(at) && at >= 0 ? at : null;
      const result = id.startsWith('chat-') ? await get('structured-chat', { id })
        : await get('transcript', { id, limit: 40, ...(anchor === null ? {} : { at: anchor }) });
      if (!Array.isArray(result.messages) || (!explicit.has(id) && !sameWorkspace(result.cwd))) {
        throw new Error('The Hub session record is unavailable');
      }
      const base = result.base || 0;
      const start = result.messages.length && anchor !== null ? Math.max(0, anchor - base - Math.floor(countSafe / 2)) : Math.max(0, result.messages.length - countSafe);
      const messages = result.messages.slice(start, start + countSafe).flatMap((msg, i) =>
        ['user', 'assistant'].includes(msg.role) && typeof msg.text === 'string'
          ? [{ i: base + start + i, role: msg.role, text: redactSecrets(msg.text).slice(0, 1100) }] : []);
      return { id, agent: result.agent, total: result.total ?? result.messages.length, messages };
    }, 'Read a limited excerpt of a Hub session. Use an ID supplied by the user or returned by the Hub tools. Pass at for a specific message number.',
    schema({ id: str, at: int, count: int }, ['id'])],
  };
}

module.exports = { localSessionTools, requestedHubSession };
