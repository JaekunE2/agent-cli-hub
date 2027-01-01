'use strict';
const fs=require('node:fs');
module.exports=async ctx=>{
  const {a,seed,reviewSettings,dir,cwd,board,save,wait,api}=ctx;
  const snapshots=[];
  const target=p=>p.tasks.find(t=>t.id==='next');
  const capture=p=>{
    const manual=p.tasks.find(t=>t.id==='manual');
    a.equal(manual.stage,'planned');
    a.ok(!manual.handoff);
    const handoff=target(p).handoff;
    if(handoff)a.deepEqual(Object.keys(handoff),['history']);
    snapshots.push(target(p).handoff?.history);
  };
  const dependencies=['one','two'];
  const tasks=[...dependencies,'next','manual'].map(id=>({
    id,title:'card '+id,after:id==='next'?dependencies:[],detail:'inspect',writePaths:[],
    autoExclude:id==='manual',stage:dependencies.includes(id)?'doing':'planned'
  }));
  const draft={...seed,tasks,reviewSettings,autopilot:true,maxConcurrent:2};
  await save(draft);
  for(const id of dependencies){
    const p=await board();
    capture(p);
    a.equal(target(p).stage,'planned');
    a.deepEqual(p.termIds,[]);
    a.deepEqual((await api('overview')).terms,[]);
    tasks.find(t=>t.id===id).stage='done';
    await save({...draft,revision:p.revision});
  }
  await wait(async()=>fs.existsSync(cwd+'/waiting-for-bind')&&target(await board()).stage==='doing','queue registration');
  const pending=await board(),t=target(pending);
  a.ok(!t.lastSessionId&&t.termId);
  const queue=await api('term/chat-queue?'+new URLSearchParams({term:t.termId,expectedStartedAt:t.lastRun.startedAt}));
  a.deepEqual(queue.items.map(r=>r.state),['queued']);
  a.match(queue.items[0].id,/^project-[a-f0-9-]{36}$/);
  a.ok(!fs.existsSync(cwd+'/'+t.termId+'.inputs'));
  capture(pending);
  fs.writeFileSync(cwd+'/allow-bind','');
  await wait(async()=>!!target(await board()).lastSessionId,'session binding');
  const running=await board(),card=target(running),id=card.termId;
  capture(running);
  a.equal(id,t.termId);
  a.equal(card.stage,'doing');
  a.equal(card.lastRun.termId,id);
  a.deepEqual(running.termIds,[id]);
  const file=cwd+'/'+id+'.inputs';
  const inputs=()=>fs.readFileSync(file,'utf8').trim().split('\n');
  a.equal(inputs().length,1);
  const prompt=require('../../scripts/native-project-unwrap.cjs')(dir,JSON.parse(inputs()[0]));
  a.match(prompt,/card next[\s\S]*card one[\s\S]*card two/);
  a.doesNotMatch(prompt,/card manual/);
  const done=await require('./project-delivery-phases-output.cjs')({...ctx,card,id,capture,target});
  const reads=await Promise.all([board(),board(),board()]);
  for(const p of reads){
    capture(p);
    a.equal(p.revision,done.revision);
    a.deepEqual(p.termIds,[id]);
  }
  a.equal(inputs().length,1);
  a.deepEqual((await api('overview')).terms.map(t=>t.id),[id]);
  require('./project-delivery-phases-history.cjs')(a,snapshots,target(done).lastRun,queue.items[0]);
};
