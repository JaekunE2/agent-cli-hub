'use strict';
const a=require('node:assert/strict');
module.exports=()=>require('./phase-fixture.cjs')(require('./w1-visual-internal-seed.cjs'),
  app=>require('./w1-visual-pty.cjs')(app,async spawn=>{
    const {server,open,data:{ids,labels}}=app;
    const pinned=ids['app-pinned'];
    const common={agent:'agy',appId:'my-app'};
    await spawn({...common,sessionId:ids['app-action']});
    await spawn({...common,sessionId:pinned,args:['--conversation',pinned]});
    const recent=async(q,options)=>{
      const res=await server.api('recent'+q,options);
      a.equal(res.status,200);
      return (await res.json()).sessions.map(r=>labels[r.sessionId]).sort();
    };
    a.deepEqual(await recent('?includeInternal=1'),Object.keys(ids).sort());
    const expected=['app-pinned','named','normal','normal-app','normal-card','normal-check','normal-side','user'];
    const terms=(await (await server.api('overview')).json()).terms;
    a.equal(terms.find(t=>t.sessionId===pinned)?.appPinned,true);
    a.equal(terms.find(t=>t.sessionId===ids['app-action'])?.appPinned,undefined);
    a.ok(terms.every(t=>!t.args&&!t.appPinnedSessionId));
    const page=await open(1280);
    await page.waitForFunction(()=>state.recent.length&&state.terms.length===2);
    const visible=await page.evaluate(local=>{
      const view=sessionVisibility(projectRunVisibility(state.projects,state.terms),getSessionGroupsData());
      return {recent:view.records('').map(r=>r.sessionId),hidden:internalHubConversation(local)};
    },require('./w1-visual-internal-data.cjs').find(row=>row.agent==='local'));
    a.equal(visible.hidden,true);
    a.deepEqual(await recent(''),expected);
    const headers={'x-token':require('node:fs').readFileSync(app.dir+'/.token','utf8'),'x-real-ip':'192.0.2.10'};
    a.deepEqual(await recent('?includeInternal=1',{headers}),expected);
    const rows=page.locator('#side .srow[data-key]');
    await page.locator('#side .srow[data-key="recent:'+ids.named+'"]').waitFor();
    const keys=await rows.evaluateAll(nodes=>nodes.map(el=>el.dataset.key));
    const shown=keys.map(key=>{
      const [kind,id]=key.split(':');
      return labels[kind==='term'?terms.find(t=>t.id===id)?.sessionId:id];
    });
    a.deepEqual(shown.sort(),expected);
    a.deepEqual(visible.recent.map(s=>labels[s]).sort(),expected);
  }));
