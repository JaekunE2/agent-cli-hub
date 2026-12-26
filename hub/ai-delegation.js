'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ALL_AGENTS = ['claude', 'codex', 'agy', 'gflow'];
const MODES = ['off', 'confirm', 'auto'];
const MAX_DEPTH_HARD = 1;
const APPROVAL_TIMEOUT_MS = 180_000;

const SECRET_PATTERNS = [
  [/\b(sk-[a-zA-Z0-9_-]{16,})\b/g, '[REDACTED_KEY]'],
  [/\b(gh[pousr]_[a-zA-Z0-9]{20,})\b/g, '[REDACTED_GH_TOKEN]'],
  [/\b(AIza[0-9A-Za-z\-_]{20,})\b/g, '[REDACTED_GOOGLE_KEY]'],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi, '$1[REDACTED_BEARER]'],
  [/((?:x-token|api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?)([^\s"'`,;}{]{8,})/gi, '$1[REDACTED]'],
];

function redactSecrets(text) {
  let out = String(text ?? '');
  for (const [re, rep] of SECRET_PATTERNS) out = out.replace(re, rep);
  return out;
}

function defaultConfig() {
  return {
    mode: 'confirm', // 'off' | 'confirm' | 'auto'
    allowedAgents: [...ALL_AGENTS],
    maxCallsPerSession: 3,
    maxCallsPerDay: 30,
    maxDepth: MAX_DEPTH_HARD,
    redactSecrets: true,
    afterApi: [],
    defaults: {
      before: 'codex',
      after: 'claude',
      ask: 'codex',
      compare: ['claude', 'codex'],
    },
    accounts: { claude: '', codex: '', agy: '', gflow: '' },
    models: { claude: '', codex: '', agy: '', gflow: '' },
    efforts: { claude: '', codex: '', agy: '', gflow: '' },
  };
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;
  const mode = MODES.includes(String(raw.mode || '')) ? String(raw.mode) : base.mode;
  const allowedAgents = Array.isArray(raw.allowedAgents)
    ? [...new Set(raw.allowedAgents.map((a) => String(a || '').toLowerCase()).filter((a) => ALL_AGENTS.includes(a)))]
    : base.allowedAgents;
  const clamp = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fb;
  };
  const normMap = (obj) => {
    const out = { claude: '', codex: '', agy: '', gflow: '' };
    if (obj && typeof obj === 'object') {
      for (const a of ALL_AGENTS) out[a] = String(obj[a] || '').trim().slice(0, 120);
    }
    return out;
  };
  const normAgent = (v, fb) => (ALL_AGENTS.includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : fb);
  const rawDef = raw.defaults && typeof raw.defaults === 'object' ? raw.defaults : {};
  const cmpPair = Array.isArray(rawDef.compare)
    ? [...new Set(rawDef.compare.map((x) => String(x || '').toLowerCase()).filter((x) => ['claude', 'codex', 'agy'].includes(x)))].slice(0, 2)
    : base.defaults.compare;
  return {
    mode,
    allowedAgents,
    ...(MODES.includes(raw.relay?.mode) && Array.isArray(raw.relay.allowedAgents) && {
      relay: { mode: raw.relay.mode, allowedAgents: [...new Set(raw.relay.allowedAgents.filter(a=>['codex','claude','agy'].includes(a)))] }
    }),
    maxCallsPerSession: clamp(raw.maxCallsPerSession, 1, 20, base.maxCallsPerSession),
    maxCallsPerDay: clamp(raw.maxCallsPerDay, 1, 500, base.maxCallsPerDay),
    maxDepth: MAX_DEPTH_HARD, // always hard-capped to prevent infinite recursion
    redactSecrets: raw.redactSecrets !== false,
    afterApi: Array.isArray(raw.afterApi) ? raw.afterApi.slice(0, 8)
      .filter(pair => typeof pair?.serverId === 'string' && pair.serverId.length <= 100 &&
        typeof pair.model === 'string' && pair.model.length <= 200)
      .map(({ serverId, model }) => ({ serverId, model })) : [],
    defaults: {
      before: normAgent(rawDef.before, base.defaults.before),
      after: normAgent(rawDef.after, base.defaults.after),
      ask: normAgent(rawDef.ask, base.defaults.ask),
      compare: cmpPair.length === 2 ? cmpPair : base.defaults.compare,
    },
    accounts: normMap(raw.accounts),
    models: normMap(raw.models),
    efforts: normMap(raw.efforts),
  };
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createAiDelegation({ baseDir, publishEvent = () => {} } = {}) {
  const filePath = path.join(baseDir || __dirname, 'data', 'ai-delegation.json');
  let config = null;
  let dailyDate = todayKey();
  let dailyCount = 0;
  const sessionCounts = new Map(); // sessionKey -> count
  const approvals = new Map();     // id -> { id, ..., resolve, timer }
  const pipelines = new Map();     // id -> { id, kind, agent, status, ... }

  const loadConfig = () => {
    if (config) return config;
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      config = normalizeConfig(raw);
    } catch {
      config = defaultConfig();
    }
    return config;
  };

  const saveConfig = (patch) => {
    const cur = loadConfig();
    const next = normalizeConfig({
      ...cur,
      ...(patch || {}),
      defaults: { ...cur.defaults, ...(patch?.defaults || {}) },
      accounts: { ...cur.accounts, ...(patch?.accounts || {}) },
      models: { ...cur.models, ...(patch?.models || {}) },
      efforts: { ...cur.efforts, ...(patch?.efforts || {}) },
    });
    config = next;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
      fs.renameSync(tmp, filePath);
    } catch {}
    publishEvent('delegation', { type: 'config' });
    return next;
  };

  const resetDayIfNeeded = () => {
    const t = todayKey();
    if (t !== dailyDate) {
      dailyDate = t;
      dailyCount = 0;
    }
  };

  const evaluatePolicy = ({ caller = 'user', agent = '', sessionKey = '', depth = 0, relay = false } = {}) => {
    const base = loadConfig();
    const cfg = relay && base.relay ? { ...base, ...base.relay } : base;
    resetDayIfNeeded();
    const ag = String(agent || '').toLowerCase();
    if (!ALL_AGENTS.includes(ag)) {
      return { ok: false, code: 'invalid-agent', error: `지원하지 않는 대상 AI입니다: ${agent}` };
    }
    if (Number(depth || 0) >= cfg.maxDepth) {
      return { ok: false, code: 'recursive-call-blocked', error: '재귀 호출 제한(최대 깊이 1)으로 인해 호출된 AI가 다른 AI를 다시 호출할 수 없습니다.' };
    }
    if (caller === 'ai') {
      if (cfg.mode === 'off') {
        return { ok: false, code: 'delegation-disabled', error: relay ? 'AI Relay의 참여 설정에서 CLI 호출을 허용하세요.' : 'Hub 설정에서 AI의 타 에이전트 호출이 꺼져 있습니다. (설정 → AI 간 호출에서 허용할 수 있습니다)' };
      }
      if (!cfg.allowedAgents.includes(ag)) {
        return { ok: false, code: 'agent-not-allowed', error: `설정된 허용 목록에 없는 AI입니다: ${ag}` };
      }
      const sKey = String(sessionKey || 'default');
      const sCount = sessionCounts.get(sKey) || 0;
      if (!relay && sCount >= cfg.maxCallsPerSession) {
        return { ok: false, code: 'session-limit-reached', error: `세션당 최대 호출 횟수(${cfg.maxCallsPerSession}회)에 도달했습니다.` };
      }
      if (!relay && dailyCount >= cfg.maxCallsPerDay) {
        return { ok: false, code: 'daily-limit-reached', error: `일일 최대 호출 횟수(${cfg.maxCallsPerDay}회)에 도달했습니다.` };
      }
    }
    return {
      ok: true,
      requireApproval: caller === 'ai' && cfg.mode === 'confirm',
      redactSecrets: cfg.redactSecrets !== false,
      pinnedAccount: cfg.accounts[ag] || '',
      pinnedModel: cfg.models[ag] || '',
      pinnedEffort: cfg.efforts[ag] || '',
    };
  };

  const recordCall = (sessionKey) => {
    resetDayIfNeeded();
    dailyCount += 1;
    const sKey = String(sessionKey || 'default');
    sessionCounts.set(sKey, (sessionCounts.get(sKey) || 0) + 1);
  };

  const requestApproval = ({ fromTermId = '', fromSessionId = '', fromLabel = '', agent = '', question = '', cwd = '', timeoutMs = APPROVAL_TIMEOUT_MS } = {}) => {
    const id = `apr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    return new Promise((resolve) => {
      const entry = {
        id,
        fromTermId: String(fromTermId || ''),
        fromSessionId: String(fromSessionId || ''),
        fromLabel: String(fromLabel || (fromTermId ? `t:${fromTermId}` : '세션')),
        agent: String(agent || ''),
        question: String(question || '').slice(0, 300),
        cwd: String(cwd || ''),
        createdAt: Date.now(),
        status: 'pending',
        resolve,
        timer: null,
      };
      entry.timer = setTimeout(() => {
        if (!approvals.has(id)) return;
        approvals.delete(id);
        publishEvent('delegation', { type: 'approval-resolved', id, approved: false, reason: 'timeout' });
        resolve({ approved: false, reason: 'timeout' });
      }, timeoutMs);
      entry.timer.unref?.();
      approvals.set(id, entry);
      publishEvent('delegation', {
        type: 'approval-requested',
        approval: {
          id: entry.id,
          fromTermId: entry.fromTermId,
          fromSessionId: entry.fromSessionId,
          fromLabel: entry.fromLabel,
          agent: entry.agent,
          question: entry.question,
          createdAt: entry.createdAt,
        },
      });
    });
  };

  const resolveApproval = (id, approved) => {
    const entry = approvals.get(String(id || ''));
    if (!entry) return false;
    clearTimeout(entry.timer);
    approvals.delete(entry.id);
    publishEvent('delegation', { type: 'approval-resolved', id: entry.id, approved: !!approved });
    entry.resolve({ approved: !!approved, reason: approved ? 'user-approved' : 'user-rejected' });
    return true;
  };

  const listApprovals = () => [...approvals.values()].map((e) => ({
    id: e.id,
    fromTermId: e.fromTermId,
    fromSessionId: e.fromSessionId,
    fromLabel: e.fromLabel,
    agent: e.agent,
    question: e.question,
    cwd: e.cwd,
    createdAt: e.createdAt,
  }));

  const prunePipelines = () => {
    const cutoff = Date.now() - 30 * 60_000;
    for (const [k, v] of pipelines) {
      if (!['pending', 'waiting-turn', 'running'].includes(v.status) && (v.updatedAt || v.createdAt) < cutoff) {
        pipelines.delete(k);
      }
    }
  };

  const createPipeline = ({ kind = 'before', agent = '', question = '', sessionId = '', termId = '', expectedStartedAt, cwd = '' } = {}) => {
    prunePipelines();
    const id = `pipe-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const rec = {
      id,
      kind: kind === 'after' ? 'after' : 'before',
      agent: String(agent || ''),
      question: String(question || '').slice(0, 2000),
      sessionId: String(sessionId || ''),
      termId: String(termId || ''),
      ...(expectedStartedAt != null && {expectedStartedAt}),
      cwd: String(cwd || ''),
      status: kind === 'after' ? 'waiting-turn' : 'running',
      sawBusy: false,
      reply: '',
      error: '',
      ms: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    pipelines.set(id, rec);
    publishEvent('delegation', { type: 'pipeline', pipeline: rec });
    return rec;
  };

  const updatePipeline = (id, patch) => {
    const rec = pipelines.get(String(id || ''));
    if (!rec) return null;
    Object.assign(rec, patch, { updatedAt: Date.now() });
    publishEvent('delegation', { type: 'pipeline', pipeline: rec });
    return rec;
  };

  const cancelPipeline = (id) => {
    const rec = pipelines.get(String(id || ''));
    if (!rec) return false;
    rec.status = 'cancelled';
    rec.updatedAt = Date.now();
    publishEvent('delegation', { type: 'pipeline', pipeline: rec });
    return true;
  };

  const listPipelines = () => {
    prunePipelines();
    return [...pipelines.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  };

  const getPublicState = () => {
    resetDayIfNeeded();
    return {
      config: loadConfig(),
      approvals: listApprovals(),
      pipelines: listPipelines(),
      dailyCount,
      dailyDate,
    };
  };

  return {
    getConfig: loadConfig,
    saveConfig,
    evaluatePolicy,
    recordCall,
    requestApproval,
    resolveApproval,
    listApprovals,
    createPipeline,
    updatePipeline,
    cancelPipeline,
    listPipelines,
    getPipeline: (id) => pipelines.get(String(id || '')) || null,
    getPublicState,
  };
}

module.exports = {
  ALL_AGENTS,
  MODES,
  MAX_DEPTH_HARD,
  redactSecrets,
  defaultConfig,
  normalizeConfig,
  createAiDelegation,
};
