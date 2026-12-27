'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createSessionRoutes } = require('../routes-sessions');
const { PTY_KEYS } = require('../immediate-send');

function fixture() {
  const empty = '› Ask Codex to do anything';
  const makeTerm = id => ({ id, cwd: process.cwd(), exited: null, meta: {}, screen: empty, writes: [] });
  const term = makeTerm('1'), other = makeTerm('2');
  const terms = new Map([[term.id, term], [other.id, other]]);
  const meta = new Map();
  let acknowledge = false;
  const hub = {
    terms, PTY_KEYS, agentOf: () => 'codex', isCodexTerm: () => true, inputReady: t => t.screen.includes('›'),
    readTerm: t => [t.screen], codexStatus: t => t.busy ? 'busy' : 'idle',
    sleep: async () => {}, waitFor: async check => check(), touchUserInput: () => {},
    ptyPost: async (id, route, payload) => {
      const t = terms.get(id);
      if (route === '/meta') {
        meta.set(id, { ...meta.get(id), ...structuredClone(payload.meta) });
      } else {
        t.writes.push(payload.data);
        if (payload.data === '\r' || payload.data === '\t') {
          if (acknowledge) {
            t.screen = t.busy && payload.data === '\r'
              ? 'Queued follow-up inputs\n  • ' + t.screen.split('\n')[0].slice(2) + '\n' + empty
              : 'Esc to interrupt';
            t.busy = true;
          }
        } else if (payload.data === '\x05\x15') t.screen = empty;
        else if (t.failPaste) return { ok: false, error: 'write refused' };
        else t.screen = '› ' + payload.data.replace(/^\x1b\[200~|\x1b\[201~$/g, '') + (t.footer || '');
      }
      return { ok: true };
    },
  };
  let routes = createSessionRoutes(hub);
  const call = async (path, body) => {
    const url = new URL(path, 'http://localhost');
    let result;
    const handled = await routes.handleSessionRoutes(url.pathname, url, { method: body ? 'POST' : 'GET' }, null,
      async () => body, (_res, status, payload) => { result = { status, ...payload }; }, () => true);
    assert.equal(handled, true);
    return result;
  };
  return {
    term, other, hub, call,
    send: (t, text, options = {}) => call('/api/term/send', { id: t.id, text, submit: true, queueIfBusy: true, waitForReady: true, defer: true, ...options }),
    list: t => call('/api/term/chat-queue?term=' + t.id),
    resolve: (t, id, action, expectedState) => call('/api/term/chat-queue', { termId: t.id, id, action, expectedState }),
    tick: () => routes.drainQueuedChat(),
    ready: () => { acknowledge = true; },
    clear: t => { t.screen = empty; t.busy = false; },
    restartRoutes: () => { routes = createSessionRoutes(hub); },
    restart() {
      for (const t of terms.values()) {
        t.meta = structuredClone(meta.get(t.id) || {});
        delete t._pendingPromptDraft;
      }
      routes = createSessionRoutes(hub);
    },
  };
}

test('messages remain bound to the selected conversation across waiting and queue restore',async()=>{
  const f=fixture();
  const t=f.term;
  let sid='original';
  f.hub.termSessionId=()=>sid;
  const options={expectedSessionId:sid};
  f.ready();
  assert.equal((await f.send(t,'first',options)).queued,true);
  f.restart();
  sid='replacement';
  await f.tick();
  assert.deepEqual(t.writes,[]);
  const item=(await f.list(t)).items[0];
  assert.equal(item.otherSession,true);
  assert.equal('text' in item,false);
  assert.equal((await f.call('/api/term/chat-queue?term=1&expectedSessionId=original')).status,409);
  const skip = {termId:t.id,id:item.id,action:'skip'};
  for(const stale of [{expectedSessionId:'original'},{expectedStartedAt:101}]) {
    const reply=await f.call('/api/term/chat-queue',{...skip,...stale});
    assert.equal(reply.status,409);
  }
  assert.equal(item.state,'not-sent');
  assert.equal(item.code,'SESSION_CHANGED');
  for (const action of ['retry','send-now']){
    const blocked=await f.resolve(t,item.id,action,'not-sent');
    assert.equal(blocked.status,409);
    assert.match(blocked.error,/세션/);
    assert.deepEqual(t.writes,[]);
  }
  const late=await f.send(t,'late',options);
  assert.equal(late.code,'SESSION_CHANGED');
  assert.equal(late.delivery,'not-sent');
  assert.equal((await f.list(t)).items.length,1);
  sid='original';
  assert.equal((await f.list(t)).items[0].text,'first');
  await f.resolve(t,item.id,'retry','not-sent');
  await f.tick();
  assert.equal((await f.list(t)).items.length,0);
  assert.equal(t.writes.filter(v=>v==='\r').length,1);
});

test('a session switch while preparing a direct message blocks the PTY write',async()=>{
  const f=fixture(),t=f.term;
  let sid='original';
  f.hub.termSessionId=()=>sid;
  f.hub.withProjectMemory=async(_t,_cli,text)=>{sid='replacement';return text;};
  f.ready();
  const result=await f.send(t,'direct',{expectedSessionId:sid,defer:false,waitForReady:false});
  assert.equal(result.code,'SESSION_CHANGED');
  assert.equal(result.delivery,'not-sent');
  assert.deepEqual(t.writes,[]);
});


test('이미지만 보낼 때 Codex 첨부 표시를 확인하면 한 번 제출하고 대기열에서 제거한다', async () => {
  const f = fixture();
  const text = 'D:\\개인\\uploads\\20261224\\145531_image.png';
  const paste = '\x1b[200~' + text + '\x1b[201~';
  const post = f.hub.ptyPost;
  f.hub.ptyPost = async (id, route, payload) => {
    const result = await post(id, route, payload);
    if (route === '/write' && payload.data === paste) f.term.screen = '› [Image #1]';
    return result;
  };
  f.ready();
  await f.send(f.term, text);
  await f.tick();
  await f.tick();
  assert.deepEqual(f.term.writes, [paste, PTY_KEYS.enter]);
  assert.deepEqual((await f.list(f.term)).items, []);
});

test('완료 후 실행은 재시작 뒤에도 실행·입력 대기를 보존하고 한 번만 전달한다', async () => {
  const f=fixture(), t=f.term;
  const info={status:'busy',turnActive:true};
  f.hub.termInfo=()=>info;
  f.ready();
  const sent=await f.send(t,'later',{defer:false,afterTurn:true});
  assert.equal(sent.queued,true);
  f.restart();
  assert.equal((await f.list(t)).items[0].afterTurn,true);
  await f.tick();
  info.status='idle';
  await f.tick();
  info.turnActive=false;
  info.needsInput=true;
  await f.tick();
  assert.deepEqual(t.writes,[]);
  info.needsInput=false;
  await f.tick();
  await f.tick();
  assert.deepEqual(t.writes,['\x1b[200~later\x1b[201~',PTY_KEYS.enter]);
});
test('협업은 접수된 기본 메시지만 검토하고 대기·실패 요청은 건너뛴다',async t=>{
  const f=fixture(),calls=[]
  f.hub.aiDelegation={getConfig:()=>({mode:'auto',allowedAgents:['agy']})}
  f.hub.termSessionId=()=>''
  t.mock.method(global,'fetch',async(url,options)=>{
    calls.push({url,data:JSON.parse(options.body)})
    return {ok:true,json:async()=>({ok:true})}
  })
  f.ready()
  const sent=await f.send(f.term,'work',{cooperate:'auto',defer:false})
  assert.equal(sent.ok,true)
  assert.equal(sent.coopNote,undefined)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,1)
  assert.match(calls[0].url,/sidechat$/)
  assert.equal(calls[0].data.agent,'agy')
  assert.match(calls[0].data.question,/work/)
  assert.equal((await f.send(f.term,'next',{cooperate:'auto'})).queued,true)
  assert.equal((await f.send(f.term,'bad',{cooperate:'auto',expectedStartedAt:100})).ok,false)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,1)
})

test('예약 검토는 복구 후 접수 시 한 번만 호출하고 제거된 요청은 보내지 않는다', async t => {
  const f = fixture(), calls = [];
  f.hub.termInfo = () => ({status:'idle'});
  f.hub.termSessionId = () => '';
  f.hub.aiDelegation = {getConfig:()=>({mode:'auto',allowedAgents:['claude','agy']})};
  t.mock.method(global,'fetch',async (_, options) => {
    calls.push(JSON.parse(options.body));
    return {ok:true,json:async()=>({ok:true})};
  });
  f.ready();
  const skip = await f.send(f.term,'skip',{cooperate:'agy'});
  await f.resolve(f.term, skip.queueId, 'skip', 'queued');
  await f.send(f.term,'later',{cooperate:'agy',afterTurn:true});
  f.restart();
  assert.equal((await f.list(f.term)).items[0].cooperate,'agy');
  assert.equal(calls.length,0);
  await f.tick();
  await f.tick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,1);
  assert.equal(calls[0].agent,'agy');
  assert.match(calls[0].question,/later/);
  f.clear(f.term);
  await f.send(f.term,'blocked',{cooperate:'agy'});
  f.hub.aiDelegation.getConfig = () => ({mode:'off'});
  await f.tick();
  await new Promise(resolve=>setImmediate(resolve));
  const view = await f.list(f.term);
  assert.equal(calls.length,1);
  assert.equal(view.items.length,0);
  assert.match(view.receipt.coopNote,/허용/);
  assert.equal(view.receipts.filter(r=>r.id===view.receipt.id).length,1);
});

test('병렬 검토를 한 번만 묶고 작업 종료 후 주 AI에 전달한다', async t => {
  const f=fixture(), info={status:'busy'};
  f.hub.termInfo=()=>info;
  f.hub.termSessionId=()=>'';
  f.hub.aiDelegation={getConfig:()=>({mode:'auto',allowedAgents:['agy','claude']})};
  const calls=[];
  t.mock.method(global,'fetch',async (_,opt)=>{
    const {agent}=JSON.parse(opt.body);
    calls.push(agent);
    return {ok:true,json:async()=>({ok:true,reply:agent+' 검토'})};
  });
  f.ready();
  await f.send(f.term,'설정 확인',{cooperate:'parallel',defer:false});
  await new Promise(resolve=>setImmediate(resolve));
  await new Promise(resolve=>setImmediate(resolve));
  await f.tick();
  const pending=(await f.list(f.term)).items;
  assert.equal(pending.length,1);
  assert.equal(pending[0].afterTurn,true);
  assert.match(pending[0].text,/agy 검토/);
  assert.match(pending[0].text,/claude 검토/);
  assert.match(pending[0].text,/질문이면 답변만/);
  assert.equal(pending[0].cooperate,undefined);
  assert.equal(f.term.writes.length,2);
  f.restart();
  f.clear(f.term);
  info.status='idle';
  await f.tick();
  await f.tick();
  assert.equal((await f.list(f.term)).items.length,0);
  assert.equal(f.term.writes.length,4);
  assert.equal(calls.length,2);
});

test('a project follow-up can clear a trusted late folder prompt while waiting', async () => {
  const f = fixture();
  const t = f.term;
  t.meta.trustStartupHooks = true;
  t.meta.queuedChat = [{ id: 'project-msg', text: 'Resume', projectFollowup: { agent: 'codex' } }];
  t.screen = 'Trust this folder?\n› Trust and continue\nOpen restricted';
  f.hub.termInfo = () => ({ startupBlock: t.screen.includes('Trust') ? 'folder-trust' : '' });
  f.hub.waitFor = async fn => await fn() || await fn();
  let runs = 0;
  f.hub.confirmTerminalStartup = async (target, opts) => {
    assert.equal(opts.trustHooks, true);
    runs++;
    f.clear(target);
  };
  const queue = require('../queued-chat').createQueuedChat(f.hub, () => {}, () => {
    assert.equal(runs, 1);
    assert.equal(f.hub.termInfo().startupBlock, '');
  });
  f.ready();
  await queue.tick();
  assert.equal(runs, 1);
  assert.deepEqual(t.writes, ['\x1b[200~Resume\x1b[201~', PTY_KEYS.enter]);
});

test('a late Codex hook confirmation holds the chat until choice keys clear it without a terminal viewer', async () => {
  const f = fixture();
  const menu = '3 hooks are new or changed.\n› 1. Review hooks\n  2. Trust all and continue\n'
    + '  3. Continue without trusting (hooks won\'t run)\nEnter to select · Esc to skip';
  const post = f.hub.ptyPost;
  let appeared = false;
  f.hub.ptyPost = async (id, route, payload) => {
    if (!appeared && route === '/meta' && payload.meta.queuedChat?.[0]?.sending) {
      appeared = true;
      f.term.screen = menu;
    }
    return post(id, route, payload);
  };
  const keys = [];
  f.term.proc = { async write(data) {
    keys.push(data);
    if (data === PTY_KEYS.enter) f.clear(f.term);
    return { ok: true };
  } };
  f.ready();
  await f.send(f.term, 'Continue the queued task');
  await f.tick();
  assert.equal((await f.list(f.term)).items[0].state, 'queued');
  assert.deepEqual(f.term.writes, []);
  await f.tick();
  assert.deepEqual(f.term.writes, []);
  assert.equal((await f.call('/api/term/send', { id: f.term.id, keys: ['down', 'enter'] })).ok, true);
  assert.deepEqual(keys, [PTY_KEYS.down, PTY_KEYS.enter]);
  await f.tick();
  await f.tick();
  assert.equal((await f.list(f.term)).items.length, 0);
  assert.deepEqual(f.term.writes, ['\x1b[200~Continue the queued task\x1b[201~', PTY_KEYS.enter]);
});

test('Codex copy mode holds a quoted message and sends it once when the input returns', async () => {
  const f = fixture();
  const { term, hub } = f;
  const text = '> [참조 #4972]\n> 개별 메시지 참조는 인용 블록으로 표시합니다.\n\n테스트';
  const paste = '\x1b[200~' + text + '\x1b[201~';
  term.screen += '\n  GPT high · D:\\demo\n  ctrl+c copy · enter copy & follow · esc clear';
  const post = hub.ptyPost;
  hub.ptyPost = async (id, route, payload) => {
    const result = await post(id, route, payload);
    if (route === '/write' && payload.data === paste) term.screen = `› [Pasted Content ${text.length} chars]`;
    return result;
  };
  f.ready();
  const sent = await f.send(term, text, { waitForReady: false, defer: false });
  assert.equal(sent.queued, true);
  await f.tick();
  const [held] = (await f.list(term)).items;
  assert.equal(held.text, text);
  assert.equal(held.state, 'queued');
  assert.match(held.error, /복사 모드.*Esc/);
  assert.deepEqual(term.writes, []);
  f.clear(term);
  await f.tick();
  await f.tick();
  assert.equal((await f.list(term)).items.length, 0);
  assert.deepEqual(term.writes, [paste, PTY_KEYS.enter]);
});

test('card replies reuse the current run, keep scoped receipts and reject changed sessions', async () => {
  const f = fixture();
  const { hub, term, other } = f;
  const events = [];
  const docs = new Map();
  const tasks = [term, other].map((t, i) => {
    const id = 'card-' + i;
    t.sid = 'session-' + i;
    docs.set(t.sid, { msgs: [
      { role: 'assistant', text: 'Reply for ' + id },
      ...Array.from({ length: 4 }, (_, n) => ({ role: 'user', text: 'Later input ' + n })),
    ] });
    t.meta.projectTask = { projectId: 'project', taskId: id };
    return { id, stage: 'doing', lastRun: { termId: t.id } };
  });
  hub.projects = { list: () => [{ id: 'project', cwd: term.cwd, tasks }], save() {} };
  hub.fingerprint = s => s;
  hub.index = docs;
  hub.termSessionId = t => t.sid;
  hub.termInfo = t => ({ status: hub.codexStatus(t) });
  hub.publishEvent = (type, event) => events.push({ type, ...event });
  const route = '/api/projects/task-reply';
  const first = { projectId: 'project', taskId: tasks[0].id, text: 'Follow-up', termId: term.id, sessionId: term.sid };
  const view = task => f.call(route + '?projectId=project&taskId=' + task.id);
  const post = (char, mode, overrides) => f.call(route, { ...first, mode, requestId: char.repeat(32), ...overrides });
  f.restartRoutes();
  assert.equal((await view(tasks[0])).messages[0].text, 'Reply for card-0');
  f.ready();
  assert.equal((await post('a', 'now')).state, 'accepted');
  const writes = term.writes.length;
  assert.equal((await post('a', 'now')).state, 'accepted');
  assert.equal(term.writes.length, writes);
  assert.equal((await post('b', 'after')).state, 'queued');
  assert.equal((await post('e', 'after', { text: 'Only remove this' })).state, 'queued');
  assert.equal((await post('e', 'cancel', { sessionId: other.sid })).status, 409);
  assert.equal((await post('a', 'cancel')).status, 409);
  assert.equal((await view(tasks[0])).receipts.at(-1).preview, 'Only remove this');
  assert.equal((await post('e', 'cancel')).state, 'skipped');
  assert.equal((await post('e', 'cancel')).status, 409);
  assert.ok(events.every(e => !e.preview));
  await f.tick();
  assert.equal(term.writes.length, writes);
  assert.equal((await post('c', 'now', { sessionId: other.sid })).status, 409);
  assert.equal((await view(tasks[1])).receipts.length, 0);
  assert.deepEqual(other.writes, []);
  f.clear(term);
  term.failPaste = true;
  await f.tick();
  assert.deepEqual((await view(tasks[0])).receipts.map(r => r.state), ['accepted', 'skipped', 'not-sent']);
  assert.ok(events.length > 2);
  assert.ok(events.every(e => e.type === 'project-reply' && e.projectId === 'project' && e.taskId === tasks[0].id
    && e.termId === term.id && e.sessionId === term.sid && e.requestId.length === 32));
  term.sid = 'new-session';
  const reconnected = await view(tasks[0]);
  assert.equal(reconnected.sessionId, 'new-session');
  assert.deepEqual(reconnected.receipts, []);
  assert.equal((await post('d', 'now', { sessionId: undefined })).status, 409);
  assert.equal((await post('d', 'now')).status, 409);
});

test('two waiting CLI answers share one slot and cannot interrupt each other', async () => {
  const f = fixture(), { hub, term, other } = f;
  const tasks = [term, other].map(t => {
    t.meta.projectTask = { projectId: 'p', taskId: t.id };
    return { id: t.id, stage: 'doing', reviewStatus: 'awaiting-input', lastRun: { termId: t.id } };
  });
  let p = { id: 'p', cwd: term.cwd, maxConcurrent: 1, tasks };
  hub.projects = { list: () => [p], save: next => { p = next; } };
  hub.fingerprint = require('../project-history').fingerprint;
  hub.termInfo = t => ({ status: hub.codexStatus(t) });
  hub.termSessionId = t => 's' + t.id;
  f.restartRoutes();
  f.ready();
  const post = t => f.call('/api/projects/task-reply', { projectId: 'p', taskId: t.id,
    termId: t.id, sessionId: hub.termSessionId(t), text: 'continue', requestId: t.id.repeat(32), mode: 'now' });
  const receipts = await Promise.all([post(term), post(other)]);
  assert.deepEqual(receipts.map(r => r.state).sort(), ['accepted', 'queued']);
  const next = term.writes.length ? other : term;
  const previous = next === term ? other : term;
  assert.equal((await post(next)).slotWait, true);
  await f.tick();
  assert.equal(next.writes.length, 0);
  p.tasks.find(t => t.id === previous.id).stage = 'done';
  await f.tick();
  assert.ok(next.writes.length > 0);
  assert.equal((await post(next)).state, 'accepted');
  assert.equal(p.tasks.find(t => t.id === next.id).reviewStatus, '');
});

function waitingTerm() {
  const f = fixture(), { hub, term } = f;
  term.meta.projectTask = { projectId: 'p', taskId: term.id };
  const waiting = { id: term.id, title: 'A', stage: 'doing', reviewStatus: 'awaiting-input', lastRun: { termId: term.id } };
  const other = { id: 'b', stage: 'doing' };
  f.current = { id: 'p', cwd: term.cwd, maxConcurrent: 1, tasks: [waiting, other] };
  hub.projects = { list: () => [f.current], save: next => { f.current = next; } };
  hub.fingerprint = require('../project-history').fingerprint;
  hub.termInfo = t => ({ status: hub.codexStatus(t) });
  hub.termSessionId = t => 's' + t.id;
  f.restartRoutes();
  f.ready();
  return f;
}

test('direct chat respects the same waiting slot and deferred answers keep their original scope', async () => {
  const f = waitingTerm();
  const blocked = await f.send(f.term, 'run', { defer: false, queueIfBusy: false });
  assert.equal(blocked.code, 'PROJECT_CAPACITY');
  assert.equal((await f.send(f.term, 'queue', { defer: false })).queued, true);
  await f.tick();
  assert.deepEqual(f.term.writes, []);
  f.current.tasks[1].stage = 'done';
  f.current.tasks[0].writePaths = ['other.js'];
  await f.tick();
  assert.equal((await f.list(f.term)).items[0].state, 'not-sent');
  assert.deepEqual(f.term.writes, []);
});

test('a direct answer returns to writing and clears its temporary reservation', async () => {
  const f = waitingTerm();
  f.current.tasks[1].stage = 'done';
  assert.equal((await f.send(f.term, 'run', { defer: false })).ok, true);
  assert.ok(f.term.writes.length);
  assert.equal(f.current.tasks[0].reviewStatus, '');
  assert.equal(f.term._projectSlot, false);
});

test('terminal card comparisons take each checkpoint at dispatch and confirmed idle', async () => {
  const f = fixture();
  const { hub, term } = f;
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-terminal-reply-'));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  const file = path.join(cwd, 'shared.txt');
  fs.writeFileSync(file, 'staged\n');
  git('add', 'shared.txt');
  fs.writeFileSync(file, 'first baseline\n');
  Object.assign(term, { cwd, sid: 'native-session' });
  term.meta.projectTask = { projectId: 'project', taskId: 'task' };
  await hub.ptyPost(term.id, '/meta', { meta: term.meta });
  const task = { id: 'task', stage: 'doing', lastRun: { termId: term.id } };
  hub.projects = { list: () => [{ id: 'project', cwd, tasks: [task] }], save() {} };
  const msgs = [];
  hub.index = new Map([[term.sid, { msgs }]]);
  hub.fingerprint = require('../project-history').fingerprint;
  hub.termSessionId = t => t.sid;
  hub.termInfo = t => ({ status: hub.codexStatus(t) });
  hub.gitCheckpoints = require('../git-checkpoints').createGitCheckpoints({ dataDir: cwd + '-data' });
  f.restartRoutes();
  f.ready();
  const route = '/api/projects/task-reply';
  const scope = { ...term.meta.projectTask, termId: term.id, sessionId: term.sid };
  const id = i => String(i).repeat(32);
  for (const [i, mode] of [[1, 'now'], [2, 'after']]) {
    const text = 'Request ' + i;
    const result = await f.call(route, { ...scope, requestId: id(i), text, mode });
    assert.equal(result.state, i === 1 ? 'accepted' : 'queued');
    if (i === 2) {
      fs.writeFileSync(file, 'second baseline\n');
      await f.tick();
    }
    assert.equal(term.busy, true);
    await f.tick();
    fs.writeFileSync(file, 'result ' + i + '\n');
    const ts = new Date().toISOString();
    msgs.push({ role: 'user', text, ts }, { role: 'assistant', text: 'Answer ' + i, ts });
    f.clear(term);
    await f.tick();
  }
  f.restart();
  for (const i of [1, 2]) {
    const result = await f.call(route + '?' + new URLSearchParams({ ...scope, requestId: id(i) }));
    assert.equal(result.state, 'available', result.error);
    assert.deepEqual(result.files, ['shared.txt']);
    assert.match(result.diff, new RegExp(i === 1 ? '-first baseline\\n\\+result 1' : '-second baseline\\n\\+result 2'));
  }
  const lookup = await f.call(route + '?' + new URLSearchParams(scope));
  assert.deepEqual(lookup.answers.map(m => m.requestId), [id(1), id(2)]);
  assert.equal(git('show', ':shared.txt'), 'staged');
  assert.equal(git('status', '--porcelain'), 'AM shared.txt');
  const wrongSession = await f.call(route + '?' + new URLSearchParams({ ...scope, sessionId: 'foreign-session', requestId: id(1) }));
  assert.equal(wrongSession.status, 404);
});

test('terminal composer follow-up queues while a Codex submission is in flight', async () => {
  const f = fixture();
  f.term._promptSubmission = true;
  const result = await f.send(f.term, 'Next prompt', { defer: false, waitForReady: false, fromTerminalInput: true });
  assert.equal(result.queued, true);
  assert.deepEqual(f.term.writes, []);
  f.term._promptSubmission = false;
  f.ready();
  await f.tick();
  assert.equal(f.term.writes.at(-2), '\x1b[200~Next prompt\x1b[201~');
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});

test('an unconfirmed head survives a Hub restart and does not block another session in the same folder', async () => {
  const f = fixture();
  const text = '한글 첫 줄\n두 번째 줄';
  const first = await f.send(f.term, text);
  const second = await f.send(f.term, 'Next');
  assert.equal(first.queued, true);
  assert.deepEqual(f.term.writes, []);
  await f.tick();
  assert.deepEqual(f.term.writes, [`\x1b[200~${text}\x1b[201~`, '\r']);
  f.restart();
  f.ready();
  await f.send(f.other, 'Separate session');
  await f.tick();
  assert.equal(f.term.writes.length, 2);
  assert.equal(f.other.writes.at(-1), '\r');
  const queue = await f.list(f.term);
  assert.deepEqual(queue.items.map(x => [x.id, x.state, x.text]), [
    [first.queueId, 'uncertain', text], [second.queueId, 'queued', 'Next'],
  ]);
  assert.equal((await f.resolve(f.term, second.queueId, 'retry')).status, 409);
  f.clear(f.term);
  assert.equal((await f.resolve(f.term, first.queueId, 'confirm')).receipt.state, 'acknowledged');
  await f.tick();
  assert.equal(f.term.writes.at(-2), '\x1b[200~Next\x1b[201~');
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});

test('removing an individual queued message leaves the other messages in order and never types into Codex', async () => {
  const f = fixture();
  f.term.busy = true;
  const first = await f.send(f.term, 'First');
  const middle = await f.send(f.term, 'Remove this');
  const last = await f.send(f.term, 'Last');
  assert.equal((await f.resolve(f.term, middle.queueId, 'skip', 'submitting')).status, 409);
  const removed = await f.resolve(f.term, middle.queueId, 'skip', 'queued');
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.items.map(item => item.id), [first.queueId, last.queueId]);
  assert.deepEqual(f.term.writes, []);
  f.restart();
  f.clear(f.term);
  f.ready();
  await f.tick();
  f.clear(f.term);
  await f.tick();
  assert.deepEqual(f.term.writes, ['\x1b[200~First\x1b[201~', '\r', '\x1b[200~Last\x1b[201~', '\r']);
});

test('skipping the head clears its own unsubmitted draft and advances the queue', async () => {
  const f = fixture();
  const first = await f.send(f.term, 'Owned draft');
  await f.send(f.term, 'Next');
  await f.tick();
  assert.equal((await f.list(f.term)).items[0].state, 'uncertain');
  assert.equal((await f.resolve(f.term, first.queueId, 'skip')).receipt.state, 'skipped');
  assert.equal(f.term.writes.at(-1), '\x05\x15');
  f.ready();
  await f.tick();
  assert.equal(f.term.writes.at(-2), '\x1b[200~Next\x1b[201~');
});

test('a failure before submit retains the text and requires recovery before retry', async () => {
  const f = fixture();
  f.term.failPaste = true;
  const first = await f.send(f.term, 'Keep this text');
  await f.tick();
  const queue = await f.list(f.term);
  assert.equal(queue.items[0].state, 'not-sent');
  assert.equal(queue.items[0].text, 'Keep this text');
  assert.equal(queue.items[0].error, 'write refused');
  await f.tick();
  assert.equal(f.term.writes.length, 1);
  f.term.failPaste = false;
  f.ready();
  assert.equal((await f.resolve(f.term, first.queueId, 'retry')).items[0].state, 'queued');
  await f.tick();
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
  assert.equal(f.term.writes.at(-1), '\r');
});

test('normal follow-ups respect a blocked item and retain both receipts after restart', async () => {
  const f = fixture();
  f.term.failPaste = true;
  const blocked = await f.send(f.term, 'Blocked message');
  await f.tick();
  f.term.failPaste = false;
  f.ready();
  const sent = await f.send(f.term, 'New message', { defer: false });
  assert.equal(sent.ok, true);
  assert.equal(sent.queued, true);
  assert.deepEqual((await f.list(f.term)).items.map(item => [item.id, item.state]), [[blocked.queueId, 'not-sent'],[sent.queueId,'queued']]);
  await f.resolve(f.term,blocked.queueId,'retry');
  await f.tick();
  f.clear(f.term);
  await f.tick();
  f.restart();
  const view=await f.list(f.term);
  assert.deepEqual(view.receipts.map(r=>[r.id,r.state]),[[blocked.queueId,'confirmed'],[sent.queueId,'confirmed']]);
  assert.equal(view.items.length,0);
});

test('busy 상태의 재전송만 완료 후 실행하고 남은 원문은 재입력하지 않는다',async()=>{
  const f=fixture(), term=f.term;
  f.hub.termInfo=()=>({status:term.busy?'busy':'idle',turnActive:term.busy});
  term.busy=true;
  term.screen='› 보류된 요청';
  f.ready();
  const sent=await f.send(term,'보류된 요청',{resendIfMissing:true,defer:false});
  assert.equal(sent.queued,true);
  await f.tick();
  assert.equal((await f.list(term)).items[0].afterTurn,true);
  assert.deepEqual(term.writes,[]);
  term.busy=false;
  await f.tick();
  assert.deepEqual(term.writes,[PTY_KEYS.enter]);
});

test('chat goes straight to a busy Codex when it has an input field', async () => {
  const f = fixture();
  f.term.busy = true;
  f.ready();
  const result = await f.send(f.term, 'Follow-up during a turn', { defer: false });
  assert.equal(result.ok, true);
  assert.equal(result.queued, undefined);
  assert.deepEqual(f.term.writes, ['\x1b[200~Follow-up during a turn\x1b[201~', '\r']);
  assert.deepEqual((await f.list(f.term)).items, []);
});

test('a message waits while the CLI has no input field and sends once it is available', async () => {
  const f = fixture();
  f.term.busy = true;
  f.term.screen = 'Working (esc to interrupt)';
  const result = await f.send(f.term, 'Send when input is available', { defer: false, waitForReady: false });
  assert.equal(result.queueState, 'queued');
  assert.match((await f.list(f.term)).items[0].error, /CLI 입력창/);
  await f.tick();
  assert.deepEqual(f.term.writes, []);
  f.term.cols = 64;
  f.term.rows = 30;
  f.hub.resizeTerm = (term, cols, rows) => {
    assert.deepEqual([cols, rows], [200, 30]);
    term.cols = cols;
    term.screen = '› Ask Codex to do anything';
  };
  f.hub.waitFor = async check => await check() || check();
  f.ready();
  await f.tick();
  await f.tick();
  assert.equal(f.term.writes.filter(key => key === '\r').length, 1);
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});

test('a restored PTY mirror is repaired before queued chat treats old output as a draft', async () => {
  const f = fixture();
  const pending = await f.send(f.term, 'Resume sending');
  f.term.screen = '› Earlier request\n  Earlier answer';
  f.term.buf = ' '.repeat(400_000);
  f.term.restoredAt = Date.now();
  let repairs = 0;
  f.hub.repairTerminalMirror = async term => {
    repairs++;
    f.clear(term);
    return true;
  };
  f.ready();
  await f.tick();
  assert.equal(repairs, 1);
  assert.deepEqual(f.term.writes, ['\x1b[200~Resume sending\x1b[201~', '\r']);
  assert.equal((await f.list(f.term)).receipt.id, pending.queueId);
});

const completedTurn = ['› Earlier request', '', '', '▸ Worked for 26s • 11:41 AM',
  '', '• Previous answer', '  more details', '', '', '', '  ? for shortcuts'].map(line => line.padEnd(200)).join('\n');

test('send now restores the missing Codex prompt without submitting a stale answer or clearing a draft', async () => {
  const f = fixture();
  const { composerText } = require('../prompt-submission');
  for (const y of [undefined, 7, 8, 9, 10]) assert.equal(composerText(completedTurn, y), null);
  const item = await f.send(f.term, 'Resume');
  f.term.screen = '› Real draft';
  const send = state => f.resolve(f.term, item.queueId, 'send-now', state);
  assert.match((await send('queued')).items[0].error, /다른 내용/);
  f.term.screen = completedTurn;
  Object.assign(f.term, { cols: 200, rows: 32 });
  const sizes = [];
  f.hub.resizeTerm = (term, cols, rows) => {
    sizes.push(rows);
    Object.assign(term, { cols, rows });
  };
  assert.match((await f.list(f.term)).items[0].error, /이전 답변/);
  const blocked = await send('not-sent');
  assert.equal(blocked.status, 409);
  assert.match(blocked.error, /새 CLI 입력창/);
  assert.equal((await f.list(f.term)).items[0].id, item.queueId);
  assert.deepEqual(sizes, [31, 32]);
  assert.deepEqual(f.term.writes, []);

  const fresh = completedTurn.replace('  ? for shortcuts', '› Real draft\n  continued\n\n  ? for shortcuts');
  f.term.screen = fresh;
  assert.match((await send('not-sent')).items[0].error, /다른 내용/);
  assert.deepEqual(f.term.writes, []);
  assert.equal(f.term.screen, fresh);

  f.term.screen = completedTurn;
  f.term._inputRedrawAt -= 11000;
  f.hub.waitFor = async check => await check() || await check();
  const resize = f.hub.resizeTerm;
  f.hub.resizeTerm = (term, cols, rows) => {
    resize(term, cols, rows);
    if (rows === 32) f.clear(term);
  };
  f.ready();
  const result = await send('not-sent');
  assert.deepEqual(sizes, [31, 32, 31, 32]);
  assert.deepEqual(f.term.writes, ['\x1b[200~Resume\x1b[201~', '\r']);
  assert.equal(result.receipt.id, item.queueId);
  assert.equal(result.receipt.state, 'confirmed');
  assert.equal(result.items.length, 0);
});

test('send now submits the selected queued item while busy and leaves the other items in order', async () => {
  const f = fixture();
  const first = await f.send(f.term, 'First');
  const selected = await f.send(f.term, 'Send this now');
  f.term.busy = true;
  f.term.screen += '\nTab to steer';
  f.term.footer = '\nTab to steer';
  f.ready();
  const result = await f.resolve(f.term, selected.queueId, 'send-now', 'queued');
  assert.deepEqual(f.term.writes, ['\x1b[200~Send this now\x1b[201~', '\t']);
  assert.deepEqual(result.items.map(item => item.id), [first.queueId]);
  assert.equal(result.receipt.id, selected.queueId);
});

test('an idle CLI receives the default send directly and explicit immediate send bypasses a pending queue', async () => {
  const f = fixture();
  f.ready();
  const direct = await f.send(f.term, 'Default direct message', { defer: false });
  assert.equal(direct.ok, true);
  assert.equal(direct.queued, undefined);
  assert.equal(f.term.writes.at(-1), '\r');
  f.clear(f.term);
  const queued = await f.send(f.term, 'Leave in queue');
  assert.equal(queued.queued, true);
  const automatic = await f.send(f.term, 'Respect the earlier queue entry', { defer: false });
  assert.equal(automatic.queued, true);
  const immediate = await f.send(f.term, 'Send immediately', { immediate: true, defer: false, waitForReady: false });
  assert.equal(immediate.immediate, true);
  assert.deepEqual(f.term.writes, ['\x1b[200~Default direct message\x1b[201~', '\r', '\x1b[200~Send immediately\x1b[201~', '\r']);
  assert.deepEqual((await f.list(f.term)).items.map(item => item.id), [queued.queueId, automatic.queueId]);
});

test('default send respects an unsubmitted draft in an idle CLI', async () => {
  const f = fixture();
  f.term.screen = '› Existing terminal draft';
  const queued = await f.send(f.term, 'Keep it separate', { defer: false, clearDraft: true });
  assert.equal(queued.queued, true);
  await f.tick();
  assert.deepEqual(f.term.writes, []);
  assert.equal(f.term.screen, '› Existing terminal draft');
});

test('a Codex conversation lock reports the actual blocker and preserves the queued prompt', async () => {
  const f = fixture();
  const text = 'Keep this branch follow-up';
  f.term.failPaste = true;
  const queued = await f.send(f.term, text);
  await f.tick();
  const writes = [...f.term.writes];
  f.term.screen = ['› Earlier request', 'Earlier answer', '🔒  This conversation is open in another app',
    'Close it there and press R to continue here.', 'r retry   f fork   ctrl+t transcript'].join('\n');
  const view = await f.list(f.term);
  assert.equal(view.items[0].text, text);
  assert.match(view.items[0].error, /다른 앱에서 이 Codex 대화/);
  const denied = await f.resolve(f.term, queued.queueId, 'send-now', 'not-sent');
  assert.equal(denied.status, 409);
  assert.match(denied.error, /터미널에서 R/);
  assert.deepEqual(f.term.writes, writes);
  f.term.failPaste = false;
  f.clear(f.term);
  f.ready();
  assert.equal((await f.resolve(f.term, queued.queueId, 'send-now', 'not-sent')).receipt.state, 'confirmed');
});

test('Codex submits a short Korean message with a wrapped drive path and goal status in the footer', async () => {
  const f = fixture();
  f.term.footer = '\n\n  GPT-6.2-Sol medium · D:\n  \\Workspace\\project\n        Goal achieved (4h 35m) · ⚠ 3 warnings · f2 to view';
  f.term.screen += f.term.footer;
  const text = '기존 dev의 최신 커밋에서는 어떤식으로 동작했는데?';
  f.ready();
  await f.send(f.term, text);
  await f.tick();
  assert.deepEqual(f.term.writes, [`\x1b[200~${text}\x1b[201~`, '\r']);
  assert.equal((await f.list(f.term)).receipt.state, 'confirmed');
});
test('SMART checks the switch at dispatch, never changes a queued prompt or exposes its suffix', async t=>{
  const f=fixture();
  f.hub.baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-progress-queue-'));
  t.after(()=>fs.rmSync(f.hub.baseDir,{recursive:true,force:true}));
  const p=f.hub.chatProgress=require('../chat-progress').createChatProgress(f.hub);
  const target={termId:'1'};
  f.ready();
  await f.send(f.term,'before');
  p.view(target,true);
  assert.equal(p.view(target).recent.length,0);
  await f.tick();
  assert.match(f.term.writes.at(-2),/before \[Hub SMART /);
  assert.equal(p.view(target).recent.length,1);
  f.clear(f.term);
  await f.send(f.term,'after');
  p.view(target,false);
  await f.tick();
  assert.equal(f.term.writes.at(-2),'\x1b[200~after\x1b[201~');
  assert.equal(p.view(target,true).currentId,null);
});

test('일반 대기열 수정과 순서 변경은 같은 버전만 허용하며 재시작에도 유지된다',async()=>{
  const f=fixture(), t=f.term;
  t.startedAt=15;
  for(const text of ['one','two','three'])await f.send(t,text);
  const [a,b,c]=(await f.list(t)).items;
  const change=(item,action,more)=>f.call('/api/term/chat-queue',{termId:t.id,id:item.id,
    action,expectedState:item.state,revision:item.revision,startedAt:t.startedAt,...more});
  assert.equal((await change(b,'edit',{text:'/exit'})).status,409);
  assert.equal((await change(b,'edit',{text:'다음\n요청'})).status,200);
  assert.equal((await change(b,'edit',{text:'stale'})).status,409);
  assert.equal((await change(c,'up',{adjacent:b.id,neighborRevision:b.revision})).status,409);
  const fresh=(await f.list(t)).items[1];
  assert.equal((await change(fresh,'up',{adjacent:a.id,neighborRevision:a.revision})).status,200);
  f.restart();
  assert.deepEqual((await f.list(t)).items.map(i=>i.text),['다음\n요청','one','three']);
  assert.deepEqual(t.writes,[]);
});

for(const agent of ['agy','claude'])test(agent+' · 완료 후 전송은 작업·승인이 끝날 때까지 보존한다',async()=>{
  const f=fixture(), t=f.term;
  f.hub.isCodexTerm=()=>false;
  f.hub.agentOf=()=>agent;
  const marker=agent==='agy'?'> ':'❯ ';
  t.screen=marker;
  f.hub.inputReady=term=>term.screen.startsWith(marker);
  f.hub.claudeStatus=term=>term.busy?'busy':'idle';
  const write=f.hub.ptyPost;
  f.hub.ptyPost=async(...args)=>{
    const result=await write(...args);
    if(args[1]!=='/meta')t.screen=t.busy?'Thinking...\nEsc to cancel':t.screen.replace(/^› /,marker);
    return result;
  };
  const info={status:'busy'};
  f.hub.termInfo=()=>info;
  const calls=[];
  f.hub.withProjectMemory=async(t,cli,text)=>{calls.push(cli);return text};
  const sent=await f.send(t,'later',{afterTurn:true});
  assert.equal(sent.queued,true);
  f.restart();f.ready();
  assert.equal((await f.list(t)).items[0].afterOnly,true);
  assert.equal((await f.resolve(t,sent.queueId,'send-now','queued')).status,409);
  await f.tick();
  info.status='idle';
  info.needsInput=true;
  await f.tick();
  assert.deepEqual(t.writes,[]);
  info.needsInput=false;
  await f.tick();
  await f.tick();
  assert.deepEqual(calls,[agent]);
  const snapshot=await f.list(t);
  assert.deepEqual(snapshot.items,[]);
  assert.equal(snapshot.receipt.state,'confirmed');
  assert.equal(t.writes.filter(x=>x===PTY_KEYS.enter).length,1);
});
