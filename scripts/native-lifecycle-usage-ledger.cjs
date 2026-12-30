'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
module.exports=async({dir,id,cid,aid,before,transcript})=>{
  const file=dir+'/data/projects.json',read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  let data;
  for(let i=0;i<100;i++){
    data=read();
    if(data.links.p1.tokenLedger[id]?.total===500)break;
    await delay(50);
  }
  const ledger=data.links.p1.tokenLedger;
  a.deepEqual(data.projects,before.projects);
  a.deepEqual(data.hidden,before.hidden);
  a.deepEqual(ledger.hidden,before.links.p1.tokenLedger.hidden);
  a.deepEqual([ledger[id].agent,ledger[id].taskId,ledger[id].kept],['codex','a',true]);
  a.deepEqual([ledger[id].input,ledger[id].output,ledger[id].cacheRead,ledger[id].total],[370,110,20,500]);
  a.equal(ledger[cid]?.total,67);a.equal(ledger[aid]?.total,109);
  a.ok(!JSON.stringify(ledger).includes('목표'));
  const current=await transcript();
  a.equal((await transcript(id,'&ifTag='+current.etag)).unchanged,true);
  a.deepEqual(read(),data);
  console.log('Project token ledger stored measurements without changing task revision, hidden or custom data');
};
