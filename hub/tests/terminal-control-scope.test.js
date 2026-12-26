'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createSessionRoutes} = require('../routes-sessions');
const {PTY_KEYS} = require('../immediate-send');

for (const swap of ['launch','session','exit','after-first','none']) {
  test('terminal input and its trace stay with the captured conversation · '+swap, async () => {
    const inputs = [];
    let sid = 'original';
    const t = {id:'7',startedAt:310,exited:null,meta:{},proc:{async write(s,ready) {
      if (swap==='session') sid='new';
      if (swap==='exit') t.exited=0;
      if (ready && !ready()) return {ok:false,cancelled:true};
      inputs.push(s);
      if (swap==='after-first') sid='new';
      return {ok:true};
    }}};
    const terms = new Map([[t.id,t]]);
    const hub = {config:{},PTY_KEYS,terms,termSessionId:()=>sid,workspaceExecution:{async guardTerm() {
      if (swap==='launch') terms.set(t.id,{...t});
    }}};
    const handle = createSessionRoutes(hub).handleSessionRoutes;
    const run = async (path,body) => {
      let r;
      const url = new URL(path,'http://localhost');
      await handle(url.pathname,url,{method:body?'POST':'GET'},{},async()=>body,
        (_,status,reply)=>r={status,...reply},()=>true);
      return r;
    };
    const result = await run('/api/term/send',{id:'7',keys:['up','enter'],expectedStartedAt:310,
      ...(swap!=='launch' && {expectedSessionId:sid})});
    const ok = swap==='none', partial = swap==='after-first';
    assert.deepEqual(inputs, ok ? [PTY_KEYS.up,PTY_KEYS.enter] : partial ? [PTY_KEYS.up] : []);
    assert.equal(result.status,ok ? 200 : 409);
    assert.equal(result.delivery,ok ? undefined : partial ? 'unconfirmed' : 'not-sent');
    assert.equal(result.code,ok ? undefined : swap==='launch' ? 'TERMINAL_CHANGED' :
      swap==='exit' ? 'TERMINAL_EXITED' : 'SESSION_CHANGED');
    const path = '/api/term/send-trace?id=7';
    if (ok) {
      const {rows} = await run(path);
      assert.equal(rows.length,1);
      assert.doesNotMatch(JSON.stringify(rows), /original|sessionId|startedAt/);
    }
    sid='new';
    assert.deepEqual((await run(path)).rows,[]);
    assert.equal((await run(path+'&expectedSessionId=original')).status,409);
    sid='original';
    terms.get(t.id).startedAt++;
    assert.deepEqual((await run(path)).rows,[]);
    assert.equal((await run(path+'&expectedStartedAt=310')).status,409);
  });
}
