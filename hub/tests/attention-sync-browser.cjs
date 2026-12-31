'use strict';
const assert=require('node:assert/strict');
require('../../scripts/preview-native-side.cjs')(async(pc,server,key,cwd)=>{
  const {readFileSync,existsSync}=require('node:fs');
  const file=cwd+'/data/attention-seen.json';
  const mobile=await pc.context().browser().newPage({viewport:{width:390,height:844}});
  const origin=new URL(pc.url()).origin;
  await mobile.request.get(origin+'/api/auth/cookie',{headers:{'x-token':key}});
  const alerts=[
    {kind:'schedules',id:'a',event:'first',title:'Schedule',ackId:'a'.repeat(64)},
    {kind:'recent',id:'b',event:'verification',at:12,title:'Report',ackId:'b'.repeat(64)},
    {kind:'structured',id:'c',event:'question',title:'Input'}
  ];
  const pty=async(route,body)=>{
    const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+'/'+route,{
      method:'POST',headers:{'x-token':key},body:JSON.stringify({id:'1',...body})});
    assert.equal(r.status,200);
    return r.json();
  };
  const {startedAt}=await pty('spawn',{cmd:process.execPath,cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    args:['-e',"process.stdin.once('data',()=>process.exit(0));setTimeout(()=>process.exit(0),30000)"],
    meta:{agent:'codex'}});
  const done=startedAt+2;
  const update=turnEndedAt=>pty('meta',{meta:{status:'idle',lastInputAt:startedAt+1,turnEndedAt}});
  try{
    await update(done);
    await pc.setViewportSize({width:1280,height:800});
    for(const p of [mobile,pc]){
      p.setDefaultTimeout(6000);
      await p.route('**/api/overview*',async route=>{
        const data=await (await server.api('overview')).json();
        const seen=existsSync(file)?JSON.parse(readFileSync(file)):[];
        data.attention=alerts.filter(item=>!seen.includes(item.ackId));
        await route.fulfill({json:data});
      });
      await p.goto(origin);
      await p.waitForFunction(()=>booted && state.terms.length);
    }
    await mobile.click('#mobileAttentionJump');
    await pc.evaluate(()=>HUB_OPS.openEventInbox());
    await pc.locator('[data-ib-ack]').first().click();
    const rows=mobile.locator('[data-side-attention]');
    await mobile.waitForFunction(()=>document.querySelectorAll('[data-side-attention]').length===2);
    assert.deepEqual(await rows.locator('.srow-t').allTextContents(),['Input','Report']);
    await pc.evaluate(()=>localStorage.setItem('ach.ackAttention.v1','["recent:b|verification|12"]'));
    await pc.reload();
    await mobile.waitForFunction(()=>document.querySelectorAll('[data-side-attention]').length===1);
    await mobile.reload();
    await mobile.waitForFunction(()=>booted&&state.attention.length===1);
    assert.equal(await mobile.evaluate(()=>state.attention[0].kind),'structured');
    await mobile.evaluate(()=>termPendingDone.set('1',setTimeout(()=>{},5000)));
    await pc.evaluate(at=>api('/api/term/seen',{method:'POST',body:{id:'1',at}}),done);
    await mobile.waitForFunction(()=>!termPendingDone.has('1')&&!state.unreadTerms.has('1'));
    await mobile.evaluate(()=>refreshOverview());
    assert.equal(await mobile.evaluate(()=>state.unreadTerms.has('1')),false);
    await pc.evaluate(()=>completionReadAction(state.terms[0]).onClick());
    await mobile.waitForFunction(()=>state.unreadTerms.has('1')&&state.terms[0].manualUnread);
    await mobile.evaluate(()=>completionReadAction(state.terms[0]).onClick());
    await pc.waitForFunction(()=>!state.unreadTerms.has('1')&&!state.terms[0].manualUnread);
    await update(done+2);
    const stale=await mobile.evaluate(([startedAt,doneAt])=>api('/api/term/unread',{method:'POST',body:{id:'1',startedAt,doneAt}}),[startedAt,done]);
    assert.ok(stale.error);
    await mobile.evaluate(()=>refreshOverview());
    assert.equal(await mobile.evaluate(()=>state.unreadTerms.has('1')),true);
    const muted=await pc.evaluate(()=>{
      state.sessionGroups={groups:[{id:'a',muteCompletion:true}],assignments:{'term:1':'a'}};
      const t={...state.terms[0],turnEndedAt:Date.now()+1,seenAt:1};
      let popups=0;
      const show=toast;
      toast=()=>popups++;
      try{fireTermDoneNotice(t,'idle');}finally{toast=show;}
      return [popups,state.unreadTerms.has('1')];
    });
    assert.deepEqual(muted,[0,true]);
    console.log('PASS sync, legacy migration, reload, live question and completion');
  }finally{
    await pty('write',{data:'end\r'});
    await mobile.close();
  }
}).catch(e=>{console.error(e);process.exitCode=1});
