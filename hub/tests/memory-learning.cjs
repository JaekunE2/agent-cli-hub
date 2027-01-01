'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pause=require('node:timers/promises').setTimeout;
require('./phase-fixture.cjs')(dir=>{
  const data=require('./memory-fixture.cjs')(dir);
  fs.writeFileSync(dir+'/data/shared-library.json','{}');
  const output=JSON.stringify({tasks:[{id:'summary',text:'Local synthetic compilation only.'}]});
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nif not "%1"=="exec" exit /b 2\r\necho '+output+'>output.json\r\n');
  return data;
},ctx=>require('./memory-terminal.cjs')(ctx,async({send,run,sessionId,dir,post})=>{
  const f=path.join(dir,'.codex','sessions','rollout-'+sessionId+'.jsonl');
  const wait=async(fn,what)=>{
    for(let i=0;i<100;i++){if(await fn())return;await pause(80)}
    throw Error(what);
  };
  const library=async()=>(await post('shared-library',{action:'list'})).json();
  const turn=async(num)=>{
    const q='앞으로 수동 검토 기준을 적용하기로 결정 '+num;
    await send(q);
    const msg=(role,text)=>JSON.stringify({type:'response_item',timestamp:new Date().toISOString(),
      payload:{type:'message',role,phase:role==='user'?undefined:'final_answer',
        content:[{type:role==='user'?'input_text':'output_text',text}]}})+'\n';
    fs.appendFileSync(f,msg('user',q)+msg('assistant','로컬 검증 이후 순서대로 적용했습니다.\npassword=syntheticPrivateValue'));
    await wait(async()=>(await run('list',{sessionId})).notes.length===num,'new turn not stored');
  };
  const {wiki}=await run('auto',{enabled:true});
  const binding=wiki.binding;
  a.equal((await post('shared-library',{action:'auto-learning',binding,agent:'codex',includeRequests:true})).status,200);
  a.equal((await run('auto')).wiki.inherit,true);
  const off=await run('wiki-learning',{binding,agent:''});
  a.equal(off.effectiveAgent,'');
  a.equal(off.includeRequest,false);
  await turn(1);
  const blocked=await library();
  a.equal(blocked.jobs.length,0);
  a.ok(!blocked.pages.some(v=>v.id.startsWith('raw/')));
  await run('wiki-learning',{binding:wiki.binding,agent:'codex',includeRequest:false});
  await turn(2);
  await wait(async()=>(await library()).jobs.some(v=>v.state==='done'),'mock compilation did not finish');
  await turn(3);
  const {jobs,pages}=await library();
  a.equal(jobs.length,1);
  const raw=pages.filter(p=>p.id.startsWith('raw/'));
  a.equal(raw.length,1);
  a.match(raw[0].text,/로컬 검증 이후/);
  a.doesNotMatch(raw[0].text,/수동 검토|syntheticPrivateValue/);
  a.ok(pages.some(p=>p.text.includes('Local synthetic compilation only.')));
  console.log('PASS global default, project opt-out, new PTY turn opt-in, answer-only, sensitive filtering, local mock compilation and deduplication');
})).catch(e=>{console.error(e);process.exitCode=1});
