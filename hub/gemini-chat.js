'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const { DEFAULT_MODEL, contentText, generateGemini, geminiModels, modelId } = require('./gemini-generate');
const { createGeminiImages } = require('./gemini-chat-images');

const validId = id => typeof id === 'string' && /^gemini-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);

function createGeminiChat(hub, generate = generateGemini) {
  const dir = path.join(hub.baseDir, 'data', 'gemini-chat');
  const file = id => path.join(dir, id + '.json');
  const versions = new WeakMap();
  function version(id) {
    const st = fs.statSync(file(id), { bigint: true, throwIfNoEntry: false });
    return st && [st.ino, st.mtimeNs, st.size].join(':');
  }
  function read(id) {
    const chat = validId(id) && readJsonSafe(file(id));
    return chat && chat.id === id ? chat : null;
  }
  function load(id) {
    if (!validId(id)) return null;
    const stamp = version(id);
    const chat = stamp && read(id);
    if (chat) versions.set(chat, stamp);
    return chat || null;
  }
  function checkCurrent(chat) {
    if (!validId(chat.id) || versions.get(chat) !== version(chat.id))
      throw new Error('대화가 갱신됐습니다. 다시 열고 시도하세요.');
  }
  function save(chat, changes) {
    checkCurrent(chat);
    writeJsonAtomic(file(chat.id), changes ? { ...chat, ...changes } : chat);
    if (changes) Object.assign(chat, changes);
    versions.set(chat, version(chat.id));
    listings?.set(chat.id, summary(chat));
  }
  const busy = new Map();
  const accounts = () => hub.geminiAccounts();
  const images = createGeminiImages(hub.baseDir);
  const modelLists = new Map();
  const messages = contents => contents.map(content => {
    const text = contentText(content);
    const user = content.role === 'user';
    return { role: user ? 'user' : 'assistant', ...(content.origin ? { origin: content.origin } : {}),
      ...(user ? (content.attachments ? { text, attachments: content.attachments } : images.split(text)) : { text }) };
  });

  async function models(account) {
    const key = accounts().find(item => item.id === account)?.apiKey();
    if (!key) return [];
    const cached = modelLists.get(account);
    if (cached?.until > Date.now() && cached.key === key) return cached.list;
    const found = await geminiModels(key).catch(() => []);
    if (found.length) modelLists.set(account, { key, list: found, until: Date.now() + 300_000 });
    return found.length ? found : [{ id: DEFAULT_MODEL, label: DEFAULT_MODEL }];
  }

  function summary({ id, contents, model, account, cwd, updatedAt, cli, group }) {
    const first = contents[0] && messages([contents[0]])[0];
    const title = first?.text.split('\n')[0].slice(0, 100) || first?.attachments?.[0]?.name || '';
    return { id, title, model, account, cwd, updatedAt, cli, hasReply: contents.at(-1)?.role === 'model', ...(group ? { group } : {}) };
  }

  let listings = null;
  function list() {
    if (!listings) {
      const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      const rows = new Map();
      for (const name of names) {
        const chat = name.endsWith('.json') && read(name.slice(0, -5));
        if (chat) rows.set(chat.id, summary(chat));
      }
      listings = rows;
    }
    return [...listings.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function view(chat) {
    return { ...summary(chat), messages: messages(chat.contents) };
  }

  function newChat({ account, model = DEFAULT_MODEL, cwd = '', group = '' }) {
    if (!accounts().some(item => item.id === account)) throw new Error('등록된 Gemini API 키를 선택하세요.');
    if (!modelId(model)) throw new Error('Gemini 모델 ID를 확인하세요.');
    if (typeof cwd !== 'string' || (cwd && !path.isAbsolute(cwd))) throw new Error('작업 폴더의 절대 경로를 입력하세요.');
    cwd = cwd || os.homedir();
    if (!fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error('작업 폴더를 찾을 수 없습니다.');
    return { id: 'gemini-' + randomUUID(), cwd: fs.realpathSync(cwd), account, model, updatedAt: Date.now(), contents: [],
      ...(typeof group === 'string' && group ? { group } : {}) };
  }

  function create(input) {
    const chat = newChat(input);
    save(chat);
    return view(chat);
  }

  async function update(chat, revision, work) {
    if (busy.has(chat.id)) throw new Error('이 대화에서 요청을 처리 중입니다.');
    if (revision !== chat.contents.length) throw new Error('대화가 갱신됐습니다. 다시 열고 시도하세요.');
    checkCurrent(chat);
    busy.set(chat.id, chat);
    try { return await work(); } finally { busy.delete(chat.id); }
  }

  function send(chat, { revision, text = '', model = chat.model, attachments = [] }, { signal, origin } = {}) {
    return update(chat, revision, async () => {
      if (chat.cli) throw new Error('이 대화는 CLI로 전환됐습니다.');
      if (typeof text !== 'string' || text.length > 100_000) throw new Error('1~100,000자의 메시지를 입력하세요.');
      if (!modelId(model)) throw new Error('Gemini 모델 ID를 확인하세요.');
      const input = images.input(text, attachments, chat.cwd);
      if (!input.text && !input.attachments.length) throw new Error('메시지를 입력하거나 파일을 첨부하세요.');
      const key = accounts().find(item => item.id === chat.account)?.apiKey();
      if (!key) throw new Error('등록된 Gemini API 키를 확인하세요.');
      const parts = input.text ? [{ text: input.text }] : [];
      const contents = [...chat.contents, { role: 'user', parts, attachments: input.attachments, ...(origin ? { origin } : {}) }];
      const wire = images.toWire(contents, chat.cwd);
      const job = !origin && hub.chatProgress?.start({sessionId:chat.id, agent:'gemini', channel:'gemini', source:revision});
      try {
        job?.state?.('running');
        const result = await generate({ key, model, contents: wire, signal,
          ...(job && {instruction:job.instruction, onText:job.write}) });
        signal?.throwIfAborted();
        if (job) {
          job.end();
          const reply = job.clean(contentText(result));
          if (!reply.trim()) throw Error('Gemini API에서 표시할 텍스트 응답을 받지 못했습니다.');
          result.parts = [{text:reply}];
        }
        contents.push(result);
        save(chat, { contents, model, updatedAt: Date.now() });
        job?.state?.('done',{final:true});
        if (!origin) hub.sessionPush?.notify('gemini:'+chat.id,'done','gemini',{title:summary(chat).title});
        return view(chat);
      } catch (error) {
        job?.state?.(signal?.aborted ? 'stopped' : 'failed');
        if (!origin) hub.sessionPush?.notify('gemini:'+chat.id,signal?.aborted ? 'stopped' : 'failed','gemini',{title:summary(chat).title});
        throw error;
      }
    });
  }

  function handoff(chat, { revision, account, model, effort, followUp = '', attachments = [] }) {
    return update(chat, revision, async () => {
      if (chat.cli) throw new Error('이 대화는 이미 CLI로 전환됐습니다.');
      if (!chat.contents.length) throw new Error('먼저 Gemini API로 대화하세요.');
      if (typeof account !== 'string' || !account || account === 'auto') throw new Error('이어갈 CLI 계정을 선택하세요.');
      if (followUp != null && (typeof followUp !== 'string' || followUp.length > 100_000)) throw new Error('후속 메시지는 최대 100,000자입니다.');
      if (!fs.statSync(chat.cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error('작업 폴더를 찾을 수 없습니다.');
      const withPaths = ({ text, attachments }) => [text, ...(attachments || []).map(item => item.path)].filter(Boolean).join('\n');
      const source = { id: chat.id, cwd: chat.cwd, title: summary(chat).title,
        msgs: messages(chat.contents).map(message => ({ role: message.role, text: withPaths(message) })) };
      const result = await hub.switchAccount({
        account, model, effort, skip: false, verifyFollowUp: true,
        followUp: withPaths(images.input(followUp || '', attachments, chat.cwd)) || '이전 대화 맥락을 확인하고 다음 지시를 기다려 주세요.',
      }, source);
      if (!result.ok) return result;
      if (!result.term) throw new Error('CLI 터미널을 열 수 없습니다.');
      const cli = { termId: result.term.id, startedAt: result.term.startedAt, sessionId: result.convertedSessionId || result.term.sessionId || '',
        agent: result.account.agent, deliveryError: result.deliveryError, handoffFile: result.deliveryError ? result.handoffFile : undefined };
      save(chat, { cli, updatedAt: Date.now() });
      return result;
    });
  }

  const start = input => send(newChat(input), { ...input, revision: 0 });
  return { load, list, view, create, start, send, handoff, models, images,
    completedChats: since => list().filter(chat => !chat.cli && chat.hasReply && chat.updatedAt > since)
      .map(chat => ({ ...chat, agent: 'gemini', status: 'done' })),
    activeChats: () => [...busy.values()].filter(chat => !chat.cli).map(chat => ({ ...summary(chat), agent: 'gemini', status: 'working' })),
    accounts: () => accounts().map(({ id, label }) => ({ id, label })) };
}

module.exports = { createGeminiChat, validId };
