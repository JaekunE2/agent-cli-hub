'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAccountSwitchService } = require('../account-switch');
const { cliModelEffortArgs } = require('../project-plan');
const CA = require('../codex-accounts');

function makeSvc({ terms, launched, waitForImpl, updateFileImpl, overrides }) {
  return createAccountSwitchService({
    baseDir: __dirname,
    config: {},
    terms,
    accountPrefs: { getForAccount: () => ({}), save() {} },
    CA: {
      ...CA,
      accounts: () => [{ id: 'acc-1', label: 'acc-1', email: 'acc1@example.com' }],
      codexExe: () => 'mock-codex',
      envFor: () => ({}),
    },
    helperCall: async () => ({ consoles: [] }),
    cleanModelEffort: (model, effort) => ({ model: model || '', effort: effort || '' }),
    cliModelEffortArgs,
    index: {
      get: (sid) => (sid ? { id: sid, agent: 'codex', file: 'mock.jsonl' } : null),
      updateFile: updateFileImpl || (async () => {}),
    },
    liveSessions: () => [],
    isCodexTerm: () => true,
    isAgyTerm: () => false,
    termSessionId: (t) => t._sid || null,
    forgetTerm: (t) => terms.delete(t.id),
    waitFor: waitForImpl || (async (fn) => !!fn()),
    sleep: async () => {},
    SUBMIT_DELAY: 1,
    createTerm: (opts) => { launched.push(opts); return { id: 'new-1', ...opts }; },
    termInfo: (t) => t, ...overrides,
  });
}

test('switch requires a stable id and only recovers a confirmed failed spawn', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json({accounts:[]}));
  for(const mode of ['missing','changed','failure','uncertain','success']){
    let writes=0, saved=0;
    const term={id:'1',_sid:mode==='missing'?'':'conversation',agent:'codex',meta:{cmd:'codex'},
      exited:null,proc:{write(){writes++;term.exited=0;}}};
    const terms=new Map([['1',term]]), launched=[];
    const svc=makeSvc({terms,launched,overrides:{termDocOf:()=>null,codexDocOf:()=>null,
      accountPrefs:{getForAccount:()=>({}),save(){saved++;}},
      createTerm(opts){
        launched.push(opts);
        const result=launched.length>1||mode==='success'?{ok:true}:mode==='failure'?{ok:false}:null;
        return {id:String(launched.length+1),spawnResult:Promise.resolve(result)};
      }}});
    const res=await svc.switchAccount({termId:'1',sessionId:mode==='changed'?'wrong':'',account:'__cli__:codex'});
    assert.equal(res.ok,mode==='success',mode);
    assert.equal(saved,Number(res.ok));
    if(['missing','changed'].includes(mode)) assert.equal(writes,0);
    assert.equal(launched.length,['missing','changed'].includes(mode)?0:mode==='failure'?2:1);
    if(mode==='failure')assert.ok(res.restored);
    for(const opts of launched)assert.ok(opts.args.includes('conversation')&&!opts.args.includes('--last'));
  }
});

test('switchAccount blocks duplicate launch when existing terminal fails to exit', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    accounts: [{ ok: true, id: 'acc-1', email: 'acc1@example.com', meters: [{ name: 'Codex 5시간 한도', usedPercent: 10 }] }],
  }));
  const launched = [];
  const stuckTerm = {
    id: '373',
    agent: 'codex',
    exited: null,
    _sid: '01a276b5-100f-7533-9b9c-bdac6a696a06',
    proc: { write: async () => ({}), kill: () => {} },
  };
  const terms = new Map([['373', stuckTerm]]);
  const svc = makeSvc({ terms, launched, waitForImpl: async () => false });

  const res = await svc.switchAccount({ sessionId: '01a276b5-100f-7533-9b9c-bdac6a696a06', account: 'acc-1' });
  assert.equal(res.ok, false);
  assert.match(res.error, /t:373/);
  assert.equal(launched.length, 0);
  assert.equal(terms.has('373'), true);
});

test('a model change checks all matching terminals before sending any control input', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json({accounts:[]}));
  const launched=[], writes=[];
  const sid='01a276b5-100f-7533-9b9c-bdac6a696a06';
  const terms=new Map(['1','2'].map(id=>[id,{
    id,_sid:sid,agent:'codex',exited:null,status:'idle',
    proc:{write:data=>writes.push(data),kill:()=>writes.push('kill')}
  }]));
  const svc=makeSvc({terms,launched});
  const req={sessionId:sid,termId:'1',account:'__cli__:codex',model:'alpha',effort:'high'};
  for(const flags of [{status:'busy'},{turnActive:true},{needsInput:true}]){
    const term=terms.get('2');
    Object.assign(term,{status:'idle',turnActive:false,needsInput:false},flags);
    const res=await svc.switchAccount(req);
    assert.equal(res.busy,true,res.error);
  }
  terms.get('2').queuedChatCount=1;
  const pending=await svc.switchAccount({...req,interrupt:true});
  assert.match(pending.error,/전송 대기/);
  assert.deepEqual(writes,[]);
  assert.deepEqual(launched,[]);
  assert.equal(terms.size,2);
});

test('switchAccount rejects concurrent switch for the same session', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    accounts: [{ ok: true, id: 'acc-1', email: 'acc1@example.com', meters: [{ name: 'Codex 5시간 한도', usedPercent: 10 }] }],
  }));
  const launched = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const terms = new Map();
  const svc = makeSvc({
    terms,
    launched,
    updateFileImpl: async () => { await gate; },
  });

  const first = svc.switchAccount({ sessionId: '01a276b5-100f-7533-9b9c-bdac6a696a06', account: 'acc-1' });
  const second = await svc.switchAccount({ sessionId: '01a276b5-100f-7533-9b9c-bdac6a696a06', account: 'acc-1' });
  assert.equal(second.ok, false);
  assert.match(second.error, /진행 중/);
  release();
  const firstRes = await first;
  assert.equal(firstRes.ok, true);
  assert.equal(launched.length, 1);
});
