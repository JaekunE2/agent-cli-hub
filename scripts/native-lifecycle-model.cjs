'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');

module.exports=async({dir,h,key,id,meta,wait,row,spawn,post})=>{
  const sid=meta.sessionId,record=dir+'/.codex/sessions/rollout-'+sid+'.jsonl';
  const base=fs.readFileSync(record,'utf8');
  const flag=dir+'/show-status',done=dir+'/model-done';
  const cmd="const fs=require('fs');let shown=false;const t=setInterval(()=>{"+
    "if(fs.existsSync('../model-done'))clearInterval(t);"+
    "else if(!shown&&fs.existsSync('../show-status')){shown=true;console.log('gpt-5.4 persistent · workspace-write')}},50);"+
    "setTimeout(()=>process.exit(2),20000).unref()";
  const {startedAt}=await spawn({...meta,model:'gpt-5.1',effort:'low'},cmd);
  const overview=async()=>(await(await h.api('overview')).json()).terms.find(t=>t.id===id);
  const recent=async headers=>{
    const r=await h.api('recent?fresh=1&agent=codex',{headers:{'x-token':key,...headers}});
    a.equal(r.status,200);
    return (await r.json()).sessions.find(s=>s.sessionId===sid);
  };
  const settings=t=>[t.model,t.effort,t.modelObserved,t.effortObserved];
  try{
    const line={type:'turn_context',timestamp:new Date().toISOString(),payload:{model:'gpt-5.3',effort:'xhigh'}};
    fs.appendFileSync(record,JSON.stringify(line)+'\n');
    const saved=['gpt-5.3','xhigh',undefined,undefined];
    a.deepEqual(settings(await recent()),saved);
    a.deepEqual(settings(await overview()),saved);
    const projected=await recent({'x-real-ip':'192.0.2.1'});
    a.deepEqual(settings(projected),saved);
    a.ok(!projected.accountId&&!projected.account&&!projected.cwd);
    fs.writeFileSync(flag,'');
    await wait(async()=>(await overview())?.model==='gpt-5.4');
    a.deepEqual(settings(await overview()),['gpt-5.4','persistent',undefined,undefined]);
    console.log('PASS confirmed local session history, remote redaction and live terminal model priority');
  }finally{
    fs.writeFileSync(done,'');
    fs.writeFileSync(record,base);
    await wait(async()=>(await row())?.exited===0);
    await post('cleanup',{id,startedAt,cleanup:'exited'});
  }
};
