'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const { isQwen4 } = require('./plugins/llm/llm-agent-core');

const levels = ['off', 'on', 'low', 'medium', 'high', 'xhigh', 'max'];
const effortId = value => value === false ? 'off' : value === true ? 'on' : value;
const localHttp = /^(localhost|\[::1\]|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)$/i;

function localServers(hub) {
  const cfg = hub.config?.llm;
  const file = path.join(hub.baseDir, 'data', 'local-llm-servers.json');
  const saved = () => readJsonSafe(file, []);
  const list = () => [...(cfg?.url ? [{ id: 'default', label: '기존 서버', url: cfg.url.replace(/\/+$/, ''),
    models: [...new Set([cfg.agentModel, cfg.model, cfg.fastModel].filter(Boolean))] }] : []), ...saved()];
  const get = id => list().find(server => server.id === (id || 'default'));
  const settingsFile = path.join(hub.baseDir, 'data', 'local-llm-settings.json');
  const settings = () => {
    const saved = readJsonSafe(settingsFile, {});
    return { limitRounds: saved?.limitRounds === true, autoApproveCommands: saved?.autoApproveCommands === true,
      autoApproveDeletes: saved?.autoApproveDeletes === true };
  };
  function setFlag(key, enabled) {
    if (!['limitRounds', 'autoApproveCommands', 'autoApproveDeletes'].includes(key) || typeof enabled !== 'boolean') {
      throw new Error('설정 값은 켜짐 또는 꺼짐이어야 합니다.');
    }
    const next = { ...readJsonSafe(settingsFile, {}), [key]: enabled };
    writeJsonAtomic(settingsFile, next);
    return settings();
  }

  // Per-server inference performance settings (serverId -> { model, effort, contextTokens }).
  const perfFile = path.join(hub.baseDir, 'data', 'local-llm-perf.json');
  const perf = () => readJsonSafe(perfFile, {});
  function setPerf(serverId, patch) {
    if (typeof serverId !== 'string' || !get(serverId)) throw new Error('등록한 서버를 찾을 수 없습니다.');
    const all = perf(), current = all[serverId] || {}, next = { ...current };
    if (patch && typeof patch === 'object') {
      if (typeof patch.model === 'string' && patch.model.length > 0 && patch.model.length <= 200) next.model = patch.model;
      // `effort` can be one of the predefined levels *or* the special "auto" value.
      // The original implementation only accepted values present in `levels`, which excludes
      // "auto".  Some servers (e.g., OpenAI‑compatible ones) expose "auto" as a valid effort
      // option via `localServers.efforts()`.  Rejecting "auto" prevents callers from persisting
      // the default automatic effort setting, leading to a mismatch between UI and stored
      // configuration.  Extend the whitelist to include "auto".
      const allowedEfforts = [...levels, 'auto'];
      if (typeof patch.effort === 'string' && allowedEfforts.includes(effortId(patch.effort))) {
        next.effort = effortId(patch.effort);
      }
      if (Number.isSafeInteger(patch.maxContextTokens) && patch.maxContextTokens > 0 && patch.maxContextTokens <= 4194304) next.maxContextTokens = patch.maxContextTokens;
    }
    if (Object.keys(next).length) all[serverId] = next; else delete all[serverId];
    writeJsonAtomic(perfFile, all);
    return all[serverId] || null;
  }

  async function json(url, body) {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(7000),
      ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    if (!res.ok) { await res.body?.cancel(); throw new Error(`HTTP ${res.status}`); }
    return res.json();
  }

  async function add({ label, url }) {
    if (typeof label !== 'string' || !label.trim() || label.length > 80 || typeof url !== 'string' || url.length > 512) {
      throw new Error('서버 이름과 API 주소를 확인하세요.');
    }
    let target;
    try { target = new URL(url); } catch { throw new Error('서버 이름과 API 주소를 확인하세요.'); }
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.search || target.hash) {
      throw new Error('인증 정보가 없는 HTTP 또는 HTTPS 주소를 입력하세요.');
    }
    if (target.protocol === 'http:' && !localHttp.test(target.hostname)) throw new Error('외부 서버는 HTTPS 주소를 사용하세요.');
    const base = target.href.replace(/\/+$/, '');
    const openai = /\/v1$/i.test(base);
    let models, contextLengths;
    try {
      const data = await json(base + (openai ? '/models' : '/api/tags'));
      models = openai ? data.data : data.models;
      if (openai && Array.isArray(models)) contextLengths = Object.fromEntries(models.filter(model =>
        typeof model?.id === 'string' && Number.isSafeInteger(model.max_model_len) && model.max_model_len > 0)
        .map(model => [model.id, model.max_model_len]));
    } catch { throw new Error('서버의 모델 목록을 불러오지 못했습니다.'); }
    models = [...new Set((Array.isArray(models) ? models : []).map(m => openai ? m?.id : m?.name)
      .filter(name => typeof name === 'string' && name.length > 0 && name.length <= 200))].slice(0, 200);
    if (!models.length) throw new Error('서버에서 사용할 수 있는 모델이 없습니다.');
    const entries = saved();
    if (list().some(server => server.url === base)) throw new Error('이미 등록된 서버입니다.');
    const server = { id: randomUUID(), label: label.trim(), url: base, models, ...(openai ? { protocol: 'openai', contextLengths } : {}) };
    writeJsonAtomic(file, [...entries, server]);
    return server;
  }

  function remove(id) {
    if (id === 'default') throw new Error('기존 서버는 설정 파일에서 관리합니다.');
    if (typeof id !== 'string' || !get(id)) throw new Error('등록한 서버를 찾을 수 없습니다.');
    writeJsonAtomic(file, saved().filter(server => server.id !== id));
  }

  async function efforts(serverId, model) {
    const server = get(serverId);
    if (!server?.models.includes(model)) throw new Error('서버와 모델을 확인하세요.');
    if (server.protocol === 'openai') {
      if (isQwen4(model)) return ['auto', 'off', 'low', 'high', 'xhigh'];
      if (/gemma-4/i.test(model)) return ['auto', 'off', 'low', 'medium', 'high'];
      if (/gpt-oss/i.test(model)) return ['auto', 'low', 'medium', 'high'];
      return ['auto'];
    }
    let info;
    try { info = await json(server.url + '/api/show', { model }); }
    catch { throw new Error('모델의 추론 설정을 불러오지 못했습니다.'); }
    const values = Array.isArray(info.thinking?.values) ? info.thinking.values : (info.capabilities?.includes('thinking') ? [false, true] : []);
    return ['auto', ...new Set(values.map(effortId).filter(value => levels.includes(value)))];
  }

  // Re-fetch the live model list from a registered server (used by the run-settings UI).
  async function models(serverId) {
    const server = get(serverId);
    if (!server) throw new Error('등록한 서버를 찾을 수 없습니다.');
    const openai = server.protocol === 'openai';
    let data;
    try { data = await json(server.url + (openai ? '/models' : '/api/tags')); }
    catch { throw new Error('서버의 모델 목록을 불러오지 못했습니다.'); }
    const list = openai ? data.data : data.models;
    const names = [...new Set((Array.isArray(list) ? list : []).map(m => openai ? m?.id : m?.name)
      .filter(name => typeof name === 'string' && name.length > 0 && name.length <= 200))];
    if (!names.length) throw new Error('서버에서 사용할 수 있는 모델이 없습니다.');
    return names;
  }
  let checking = false;
  async function compatibility(id, model, signal) {
    const server = typeof id === 'string' && id && get(id);
    if (!server?.models?.includes(model) || typeof model !== 'string' || !model.trim() || model.length > 200) {
      throw new Error('서버와 모델을 확인하세요.');
    }
    const url = new URL(server.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
        !localHttp.test(url.hostname) || /[:-]cloud(?:$|:)/i.test(model)) {
      throw new Error('이 PC 또는 내부망에 등록된 로컬 모델을 선택하세요.');
    }
    if (checking) throw new Error('호환성 검사가 이미 진행 중입니다.');
    checking = true;
    try {
      const saved = perf()[id];
      const think = modelThinking(model, saved?.model === model ? saved.effort : 'auto', server);
      const endpoint = server.url + (server.protocol === 'openai' ? '' : '/v1') + '/chat/completions';
      return await require('./local-llm-compatibility')(endpoint, model, think, signal);
    } finally { checking = false; }
  }
  return { list, get, add, remove, efforts, models, perf, setPerf, settings, setFlag, compatibility };
}

function modelThinking(model, effort, server) {
  if (server?.protocol === 'openai' && isQwen4(model) && (!effort || effort === 'auto')) return undefined;
  if (effort === 'off') return false;
  if (effort === 'on') return true;
  if (levels.includes(effort)) return effort;
  return isQwen4(model) ? 'low' : undefined;
}

module.exports = { localServers, modelThinking, levels };
