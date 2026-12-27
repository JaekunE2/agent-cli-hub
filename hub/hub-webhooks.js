'use strict';
const fs = require('fs');
const path = require('path');

const providers = {
  slack: ['hooks.slack.com', (text) => ({ text })],
  dooray: ['hook.dooray.com', (text) => ({ text, botName: 'Agent CLI Hub' })],
  discord: ['discord.com', (text) => ({ content: text, allowed_mentions: { parse: [] } })],
  telegram: ['api.telegram.org', (text, chat_id) => ({ text, chat_id, link_preview_options: { is_disabled: true } })],
};

function isPublicHttpsHost(host) {
  const h = String(host || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|\[?::1\]?|\[?fe80:|\[?fc|\[?fd)/i.test(h)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
  return h.includes('.');
}

function buildSinks(settings = {}) {
  const sinks = Object.entries(providers).flatMap(([name, [host, payload]]) => {
    if (!settings[name] || (name === 'telegram' && !settings.telegramChatId)) return [];
    try {
      const url = new URL(settings[name]);
      const prefix = { slack: '/services/', dooray: '/services/', discord: '/api/webhooks/', telegram: '/bot' }[name];
      if (url.protocol !== 'https:' || url.hostname !== host || url.port || url.username || url.password ||
          !url.pathname.startsWith(prefix) || (name === 'telegram' && !url.pathname.endsWith('/sendMessage'))) return [];
      return [{ name, url, payload }];
    } catch { return []; }
  });
  if (settings.generic) {
    try {
      const url = new URL(settings.generic);
      if (url.protocol === 'https:' && !url.username && !url.password && isPublicHttpsHost(url.hostname)) {
        sinks.push({ name: 'generic', url, payload: (text, _chatId, meta) => ({ text, ...meta }) });
      }
    } catch {}
  }
  return sinks;
}

function parseBaseUrl(hubUrl) {
  try {
    const candidate = new URL(hubUrl);
    if (['https:', 'http:'].includes(candidate.protocol) && !candidate.username && !candidate.password) {
      return new URL('/', candidate.origin);
    }
  } catch {}
  return null;
}

function makeWebhookNotifier(initialSettings = {}, fetcher = fetch, opts = {}) {
  const storePath = opts.storePath || '';
  const loadStored = () => {
    if (!storePath) return {};
    try {
      const raw = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      return raw && typeof raw === 'object' ? raw : {};
    } catch { return {}; }
  };
  let settings = { ...(initialSettings || {}), ...loadStored() };
  let sinks = buildSinks(settings);
  let base = parseBaseUrl(settings.hubUrl);

  const rebuild = () => {
    sinks = buildSinks(settings);
    base = parseBaseUrl(settings.hubUrl);
  };

  const {randomUUID}=require('node:crypto');
  let revision=randomUUID();
  const checks=new Map();
  const getPublicConfig = () => ({
    testByChannel:true,revision,
    tests:Object.fromEntries(checks),
    hubUrl:base?.origin||'',
    hasTelegramChat:!!settings.telegramChatId,
    configured: {
      slack: Boolean(settings.slack && sinks.some((s) => s.name === 'slack')),
      dooray: Boolean(settings.dooray && sinks.some((s) => s.name === 'dooray')),
      discord: Boolean(settings.discord && sinks.some((s) => s.name === 'discord')),
      telegram: Boolean(settings.telegram && sinks.some((s) => s.name === 'telegram')),
      generic: Boolean(settings.generic && sinks.some((s) => s.name === 'generic')),
    },
    enabled: sinks.length > 0,
  });

  const updateConfig = (patch = {}) => {
    const next = { ...settings };
    if (typeof patch.hubUrl === 'string') next.hubUrl = patch.hubUrl.trim();
    if (patch.telegramChatId !== undefined) next.telegramChatId = String(patch.telegramChatId || '').trim();
    for (const key of ['slack', 'dooray', 'discord', 'telegram', 'generic']) {
      if (patch[`clear_${key}`]) {
        next[key]='';
        if(key==='telegram')next.telegramChatId='';
      } else if (typeof patch[key] === 'string' && patch[key].trim()) {
        next[key] = patch[key].trim();
      }
    }
    if(patch.hubUrl && !parseBaseUrl(next.hubUrl))throw Error('허브 링크의 주소를 확인하세요.');
    const valid=buildSinks(next);
    for(const k of ['slack','dooray','discord','telegram','generic']){
      if(patch[k] && !valid.some(s=>s.name===k))throw Error('채널 주소 또는 필수 입력을 확인하세요.');
    }
    if (storePath) {
      fs.mkdirSync(path.dirname(storePath), { recursive: true });
      const tmp = `${storePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
      fs.renameSync(tmp, storePath);
    }
    for(const key of checks.keys()){
      if(next[key]!==settings[key] || (key==='telegram' && next.telegramChatId!==settings.telegramChatId)) checks.delete(key);
    }
    settings=next;
    revision=randomUUID();
    rebuild();
    return getPublicConfig();
  };

  const send = (message, target, channel) => {
    if (!sinks.length) return Promise.resolve([]);
    const link = base && new URL(base);
    if (link) link.searchParams.set('open', target);
    const text = [`Agent CLI Hub · ${message}`, link?.href].filter(Boolean).join('\n');
    const meta = { event: message, target: target || '', link: link?.href || '', timestamp: new Date().toISOString() };
    return Promise.all(sinks.filter(s=>channel===undefined||s.name===channel).map(async ({ name, url, payload }) => {
      try {
        const res = await fetcher(url, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload(text, settings.telegramChatId, meta)),
        });
        if (!res.ok) console.warn(`Hub webhook ${name} returned HTTP ${res.status}`);
        await res.body?.cancel?.();
        return { name, ok: !!res.ok, status: res.status || 0 };
      } catch {
        console.warn(`Hub webhook ${name} delivery failed`);
        return { name, ok: false, status: 0 };
      }
    }));
  };

  let priorTerms;
  let priorGpu;
  function sample(overview, gpu) {
    if (!sinks.length) return;
    const terms = new Map(overview.terms.filter(term => term.agent && term.agent !== 'shell').map(t => [String(t.id), t]));
    for (const [id, term] of terms) {
      const before = priorTerms?.get(id);
      if (!before) continue;
      const attention = term.needsInput || ['permission', 'confirmation', 'folder-trust'].includes(term.startupBlock);
      const wasAttention = before.needsInput || ['permission', 'confirmation', 'folder-trust'].includes(before.startupBlock);
      if (attention && !wasAttention) void send('터미널 입력 또는 승인 대기', `t:${id}`);
      else if (before.exited === null && typeof term.exited === 'number' && term.exited !== 0) void send('터미널 오류 종료', `t:${id}`);
      else if (!attention && before.status === 'busy' && (term.status === 'idle' || term.exited === 0)) {
        const aborted = term.turnAborted && (!term.turnEndedAt || term.turnEndedAt >= (term.lastInputAt || 0));
        const outcome = term.directOutcome || (term.turnStoppedAt || aborted ? 'stopped' : 'done');
        if (outcome === 'stopped') void send('터미널 작업 중단', `t:${id}`);
        else if (outcome === 'failed') void send('터미널 작업 실패', `t:${id}`);
        else void send('터미널 작업 완료', `t:${id}`);
      }
    }
    const errors = new Set(gpu.gpus.filter(g => g.error).map(g => g.key || g.host || 'local'));
    if (gpu.error) errors.add('probe');
    if (priorGpu && [...errors].some(key => !priorGpu.has(key))) void send('GPU 상태 확인 필요', 'gpu');
    priorTerms = terms;
    priorGpu = errors;
  }
  return {
    get enabled() { return sinks.length > 0; },
    send,
    sample,
    getPublicConfig,
    updateConfig,
    async sendTest(channel){
      const before=settings;
      const results=await send('웹훅 연결 테스트 알림','home',channel);
      for(const {name,ok,status} of results)if(before===settings)checks.set(name,{ok,status,at:Date.now()});
      return results;
    },
  };
}

module.exports = { makeWebhookNotifier };
