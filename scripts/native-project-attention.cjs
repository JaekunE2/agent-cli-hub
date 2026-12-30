'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({cwd,host,key})=>{
  const post=await host.api('projects',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({name:'leader',cwd,agent:'codex',termIds:[],tasks:[]})});
  a.equal(post.status,200);
  const {project:{id}}=await post.json();
  const data=cwd+'/data/projects.json',raw=JSON.parse(fs.readFileSync(data));
  const p=raw.projects.find(r=>r.id===id);
  p.tasks=Array.from({length:200},(_,i)=>({id:'task-'+i,title:'작업'+i,stage:'doing',after:[],writePaths:[],
    lastOutput:'answer '+i}));
  p.tasks[0].reviewStatus='awaiting-input';
  p.tasks[2].scopeAlert={};
  Object.assign(p.tasks[4],{stage:'done',reviewPaused:true});
  const turns=p.tasks.map((t,i)=>({id:(i+1).toString(16).padStart(32,'0'),taskIds:[t.id],
    version:'',state:'delegated',reply:'answer',prompt:'task'}));
  raw.links??={};
  raw.links[id]={leaderTurns:turns};
  const save=()=>fs.writeFileSync(data,JSON.stringify(raw));
  save();
  const get=async(extra='')=>{
    const r=await host.api('projects/leader?projectId='+id+'&receipt='+turns[0].id+extra);
    a.equal(r.status,200);return r.json();
  };
  const summary=await get('&compact=1');
  a.equal(summary.summary.count,200);
  a.equal(summary.summary.visibleCount,82);
  a.deepEqual(summary.summary.waitingIds,['task-0','task-2']);
  a.equal(summary.receipt.state,'attention');
  const full=await get();
  a.equal(full.turns[0].cards[0].activity.messages[0].text,'answer 0');
  a.deepEqual(full.replyKeys,summary.replyKeys);
  a.equal(full.replyKeys.length,82+24);
  a.equal((await get('&compact=1&since='+summary.turnsRevision)).unchanged,true);
  p.tasks[0].lastOutput='changed live answer';
  save();
  a.notDeepEqual((await get('&compact=1&since='+summary.turnsRevision)).replyKeys,summary.replyKeys);
  delete p.tasks[0].reviewStatus;
  save();
  const closed=await get('&compact=1');
  a.equal(closed.summary.visibleCount,81);
  a.deepEqual(closed.summary.waitingIds,['task-2']);
  a.equal(closed.receipt.state,'queued');
  console.log('leader attention pinned old requests, compact/full reply keys, live delta and resolution passed');
};
