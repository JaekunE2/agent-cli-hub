'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;

module.exports=async({p,q,lab},post)=>{
  async function api(op,args={},status=200){
    const r=await post('preview',{appId:'demo',op,...args});
    a.equal(r.status,status,op);
    return r.json();
  }
  const {reports}=await api('history');
  const source=reports[0];
  a(source.passed&&source.replayable);
  const pending=api('replay',{id:source.id,pause:true,record:true});
  pending.catch(()=>{});
  let active,resumed=false;
  try{
    for(let n=0;n<150&&!active;n++){
      active=(await api('history')).active[0];
      if(!active)await wait(80);
    }
    a(active,'paused replay listed in history');
    await api('observe',{id:active.id,appId:'other'},404);
    await lab(true);
    await q('[data-reports] button').filter({hasText:'실시간 보기'}).click();
    const resume=q('[data-reports] button').filter({hasText:'계속'});
    await resume.waitFor();
    await q('[data-reports] ~ .views .lab-screen img').click();
    await q('[data-reports] ~ p').filter({hasText:'직접 조작 1회'}).waitFor();
    const polls=[];
    p.on('response',r=>{
      if(!r.url().endsWith('/api/preview'))return;
      const body=r.request().postDataJSON();
      if(body?.op==='observe'&&body.autoObserve&&body.id===active.id)polls.push(r);
    });
    await resume.click();
    const report=await pending;
    resumed=true;
    a(report.passed&&report.video&&report.assisted&&!report.replayable);
    a.equal(report.replayOf,source.id);
    a.deepEqual(report.devices.map(r=>r.width),[1280,390]);
    const completed={id:report.id,autoObserve:true};
    await api('observe',{id:report.id},404);
    await api('observe',{...completed,appId:'other'},404);
    await api('observe',{...completed,action:'resume'},404);
    await api('observe',{...completed,id:'missing'},404);
    await api('replay',{id:report.id},409);
    const row=q('[data-reports] p').first();
    await row.locator('button').filter({hasText:'직접 조작 · 통과'}).waitFor();
    a(polls.length&&polls.every(r=>r.ok()));
    a.deepEqual(await polls.at(-1).json(),{ended:true});
    await p.keyboard.press('Escape');
    await p.locator('.preview-lab').waitFor({state:'detached'});
    await lab(true);
    await row.locator('button').filter({hasText:'직접 조작 · 통과'}).click();
    a.equal(await row.locator('button').count(),1);
    await q('[data-reports] ~ .views img').nth(1).waitFor();
    await q('[data-videos] a').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('.preview-lab').waitFor({state:'detached'});
    console.log('PASS live observation, manual takeover, scoped access and assisted replay block');
  }finally{
    if(active&&!resumed){
      await post('preview',{appId:'demo',op:'observe',id:active.id,action:'resume'});
      await pending.catch(()=>{});
    }
  }
};
