'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const { providers, agents } = require('./structured-providers');

const validId = id => typeof id === 'string' && /^chat-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const busyStatuses = new Set(['working', 'waiting', 'stopping']);

function createStructuredChat(hub, service = providers(hub)) {
  const dir = path.join(hub.baseDir, 'data', 'structured-chat');
  const file = id => path.join(dir, id + '.json');
  const active = new Map();
  const listeners = new Map();
  let summaries;
  const nativeIds = new Map();
  const save = chat => {
    writeJsonAtomic(file(chat.id), chat);
    summaries?.set(chat.id, summary(chat));
    if (chat.nativeId) nativeIds.set(chat.id, chat.nativeId);
  };
  const load = id => validId(id) ? active.get(id)?.chat || readJsonSafe(file(id), null) : null;
  const summary = ({ id, title, agent, account, cwd, updatedAt, group }) => ({ id, title, agent, account, cwd, updatedAt, group });
  const view = chat => ({
    ...summary(chat), messages: chat.messages, revision: chat.messages.length,
    status: busyStatuses.has(chat.status) && !active.has(chat.id) ? 'uncertain' : chat.status,
    error: chat.error, partial: active.get(chat.id)?.text || '', prompt: active.get(chat.id)?.prompt?.view,
  });
  function subscribe(id, listener) {
    const group = listeners.get(id) || new Set();
    listeners.set(id, group);
    group.add(listener);
    return () => {
      group.delete(listener);
      if (!group.size) listeners.delete(id);
    };
  }
  function publish(chat) {
    for (const listener of listeners.get(chat.id) || []) listener(chat);
  }
  function list(agent, group) {
    if (!summaries) {
      const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      const saved = names.filter(name => name.endsWith('.json')).map(name => load(name.slice(0, -5))).filter(Boolean);
      for (const chat of saved) if (chat.nativeId) nativeIds.set(chat.id, chat.nativeId);
      summaries = new Map(saved.map(chat => [chat.id, summary(chat)]));
    }
    return [...summaries.values()].filter(chat => (!agent || chat.agent === agent) && (group == null || chat.group === group))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
  function create({ cwd = '', agent, account, group = '' }) {
    if (!Object.hasOwn(agents, agent) || !service.accounts(agent).some(entry => entry.id === account)) {
      throw new Error('실행 계정을 선택하세요.');
    }
    if (typeof cwd !== 'string' || (cwd && !path.isAbsolute(cwd))) throw new Error('작업 폴더의 절대 경로를 입력하세요.');
    cwd ||= os.homedir();
    if (!fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error('작업 폴더를 찾을 수 없습니다.');
    if (typeof group !== 'string' || group.length > 200) throw new Error('세션 그룹을 확인하세요.');
    const chat = { id: 'chat-' + randomUUID(), cwd: fs.realpathSync(cwd), agent, account, group,
      title: '', messages: [], status: 'idle', updatedAt: Date.now() };
    save(chat);
    return view(chat);
  }
  function actions(run) {
    const { chat } = run;
    return {
      nativeId(id) { if (typeof id === 'string' && id && chat.nativeId !== id) { chat.nativeId = id; save(chat); } },
      delta(text) {
        if (typeof text !== 'string' || !text || run.text.length >= 300_000) return;
        run.text += text.slice(0, 300_000 - run.text.length);
        publish(chat);
      },
      fallbackText(text) {
        if (!run.text && typeof text === 'string') {
          run.text = text.slice(0, 300_000);
          publish(chat);
        }
      },
      stopped: () => run.stopping,
      onStop(fn) { run.stop = fn; if (run.stopping) stop(chat); },
      ask(title, buttons, fallback, suggestions, secret = false) {
        if (run.stopping || run.prompt || (!buttons.length && !suggestions)) return Promise.resolve(fallback);
        return new Promise(resolve => {
          run.prompt = { fallback, resolve, view: { id: randomUUID(), title: String(title || '').slice(0, 2000), buttons,
            ...(suggestions ? { suggestions, secret } : {}) } };
          chat.status = 'waiting';
          publish(chat);
        });
      },
    };
  }
  function send(chat, { text, revision }, origin) {
    if (active.has(chat.id)) throw new Error('이미 작업 중입니다.');
    if (revision !== chat.messages.length) throw new Error('대화가 갱신됐습니다. 다시 확인하세요.');
    if (typeof text !== 'string' || !text.trim() || text.length > 100_000) throw new Error('1~100,000자의 메시지를 입력하세요.');
    chat.title ||= text.trim().split('\n')[0].slice(0, 100);
    chat.messages.push({ role: 'user', text, ...(origin ? { origin } : {}) });
    Object.assign(chat, { status: 'working', error: '', updatedAt: Date.now() });
    save(chat);
    const run = { chat, text: '', stopping: false };
    active.set(chat.id, run);
    publish(chat);
    run.done = Promise.resolve().then(() => service.run(chat, text, actions(run))).then(status => {
      chat.status = status === 'stopped' ? 'stopped' : 'done';
    }, error => {
      chat.status = 'failed';
      chat.error = String(error?.message || '에이전트가 작업을 완료하지 못했습니다.').slice(0, 1200);
    }).finally(() => {
      run.prompt?.resolve(run.prompt.fallback);
      if (run.text) chat.messages.push({ role: 'assistant', text: run.text });
      chat.updatedAt = Date.now();
      active.delete(chat.id);
      try { save(chat); } finally { publish(chat); }
    });
    run.done.catch(() => {});
    return view(chat);
  }
  function answer(chat, { promptId, value }) {
    const run = active.get(chat.id), prompt = run?.prompt;
    if (!prompt || prompt.view.id !== promptId) throw new Error('이미 처리된 요청입니다.');
    const { buttons, suggestions } = prompt.view;
    if (typeof value !== 'string' || value.length > 10_000 ||
      (buttons.length && !buttons.some(button => button.value === value)) || (!buttons.length && !suggestions)) {
      throw new Error('답변 값을 확인하세요.');
    }
    run.prompt = null;
    chat.status = 'working';
    prompt.resolve(value);
    publish(chat);
    return view(chat);
  }
  function stop(chat) {
    const run = active.get(chat.id);
    if (!run) return view(chat);
    run.stopping = true;
    chat.status = 'stopping';
    run.prompt?.resolve(run.prompt.fallback);
    run.prompt = null;
    if (run.stop) {
      const abort = run.stop;
      run.stop = null;
      Promise.resolve().then(abort).catch(() => {});
    }
    publish(chat);
    return view(chat);
  }
  return { create, load, list, view, send, answer, stop, subscribe, accounts: service.accounts,
    wait: id => active.get(id)?.done,
    nativeIds: () => { if (!summaries) list(); return new Set(nativeIds.values()); } };
}

module.exports = { createStructuredChat, validId };
