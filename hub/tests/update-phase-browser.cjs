'use strict';
const a=require('node:assert/strict');
const en=process.env.ACH_LANG==='en';
require('./update-phase-fixture.cjs')(async({data,open,server,post})=>{
  const {old,next,head,read,save,check,available,cmd}=data;
  const query=async()=>(await server.api('system/update')).json();
  const apply=b=>post('system/update/apply',b);
  a.equal((await apply({tag:'v9.9.9'})).status,409);
  for(const width of [1280,390]){
    const p=await open(width);
    const reading=new Set();
    let peak=0;
    p.on('request',r=>{
      if(r.url().endsWith('/api/system/update'))peak=Math.max(peak,reading.add(r).size);
    });
    p.on('response',r=>reading.delete(r.request()));
    p.on('requestfailed',r=>reading.delete(r));
    const go=()=>p.evaluate(()=>select({kind:'appearance',focusSection:'hub-update'}));
    const key=k=>p.keyboard.press(k),l=s=>p.locator(s);
    await go();
    const applyBtn=l('#hubUpdApplyBtn'),undo=l('#hubUpdRollbackBtn');
    await applyBtn.waitFor({timeout:15000});
    await p.evaluate(()=>Promise.all(Array.from({length:3},()=>window.refreshHubUpdateState())));
    a.equal(peak,1);
    await applyBtn.focus();await key('Enter');
    await l('dialog.hub-confirm').waitFor();
    await key('Escape');a.equal(head(),old);
    await applyBtn.click();await l('dialog.hub-confirm').waitFor();await key('Tab');await key('Enter');
    await undo.waitFor({timeout:20000});
    a.equal(head(),next);check();
    const done=read();
    a.equal(done.audit.stage,'apply');a.equal(done.rollback.commit,old);
    a.equal(done.audit.sourceVerified,true);a.equal(done.audit.changedFiles,1);
    await l('[data-update-audit]').filter({hasText:en?'Target commit matches':'대상 커밋 일치'}).waitFor();
    a.equal(done.rollback.applied,next);
    if(width===390){
      save({pendingUpdate:done.rollback,available});
      const r=await query();
      a.ok(r.recoveryRequired&&!r.pending);
      a.equal((await apply({})).status,409);
      await p.reload();await p.waitForFunction(()=>booted);await go();
      await p.waitForFunction(label=>document.querySelector('#hubUpdateBadgeSlot')?.innerText.includes(label),
        en?'Recovery required':'복구 필요');
    }
    await undo.focus();await key('Enter');await l('dialog.hub-confirm').waitFor();
    await key('Escape');await l('dialog.hub-confirm').waitFor({state:'detached'});
    a.equal(head(),next);
    peak=0;
    const result=p.waitForResponse(r=>r.url().endsWith('/api/system/update/rollback'),{timeout:20000});
    await undo.click();await key('Tab');await key('Enter');
    const response=await result;
    if(!response.ok()){
      const body=await response.json();
      console.log('rollback',response.status(),body.error,'dirty',body.dirtyFiles?.length,
        'branch',cmd('branch','--show-current'),'current',head()===next?'release':head()===old?'old':'other');
    }
    a.ok(response.ok());
    await undo.waitFor({state:'detached',timeout:20000});
    a.equal(head(),old);check();a.ok(peak<=1,'overlapping rollback polls: '+peak);
    a.equal(read().audit.stage,'rollback');a.equal(read().audit.sourceVerified,true);
    a.equal((await query()).recoveryRequired,false);
    a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    save({available});
    console.log('PASS update cancel, apply, rollback, data preservation',width);
  }
  a.equal((await apply({})).status,200);
  cmd('commit','--allow-empty','-m','new local work');
  const newer=head();
  a.equal((await post('system/update/rollback',{})).status,409);
  a.equal(head(),newer);check();
  console.log('PASS newer commit protected');
}).catch(e=>{console.error(e);process.exitCode=1});
