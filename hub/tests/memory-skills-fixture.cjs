'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const pause=require('node:timers/promises').setTimeout;
function seed(dir){
  const vaultDir=path.join(dir,'vault');
  fs.mkdirSync(vaultDir);
  fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({vaultDir}));
  const data=require('./memory-fixture.cjs')(dir);
  fs.mkdirSync(path.join(dir,'.codex','skills'),{recursive:true});
  fs.writeFileSync(path.join(dir,'data','shared-library.json'),'{"recall":false}');
  return data;
}

module.exports=check=>require('./phase-fixture.cjs')(seed,ctx=>require('./memory-terminal.cjs')(ctx,async term=>{
  const {run,sessionId,send,dir}=term;
  const {message}=require('./memory-boundary-events.cjs')(term);
  const deadline=Date.now()+12000;
  const wait=async(test,label)=>{
    do{if(await test())return;await pause(80)}while(Date.now()<deadline);
    a.fail('Timed out waiting for '+label);
  };
  const list=()=>run('auto-skills',{});
  const deny=async body=>{
    const r=await term.post('project-memory',{action:'auto-skills',cwd:ctx.data.cwd,...body});
    a.equal(r.status,400);
  };
  const act=async(op,body)=>run('auto-skills',{op,...body,revision:(await list()).revision,
    ...(op==='preview'?{}:{confirmed:true})});
  async function mode(mode){
    await act('set',{mode});
    a.equal((await list()).mode,mode);
  }
  let count=0;
  async function turn([request,answer]){
    await send(request);
    message('user',request);
    message('assistant',answer);
    ++count;
    await wait(async()=>(await run('list',{sessionId})).notes.length===count,'PTY turn '+count);
  }
  async function item(status){
    await wait(async()=>(await list()).items.some(v=>v.status===status),status);
    const {items}=await list();
    a.equal(items.length,1);
    const [v]=items;
    a.equal(v.status,status);
    a.equal(v.source,'session');
    a.equal(v.agent,'codex');
    a.match(v.id,/^hub-[a-z0-9-]{1,45}$/);
    a.ok(v.title.trim());
    a.ok(Array.isArray(v.steps)?v.steps.length>0:v.steps>0);
    return v.id;
  }
  async function hint(query,id){
    const input=await send(query);
    a.doesNotMatch(input,/SKILL\.md|description:|name: hub-/);
    a.deepEqual([...input.matchAll(/\(관련 스킬 ID 제안\) ([a-z0-9-]+)/g)].map(m=>m[1]),id?[id]:[]);
  }
  await run('auto',{enabled:true});
  const start=await list();
  a.ok(start.projectEnabled&&start.vaultReady);
  a.equal(start.mode,'off');
  a.deepEqual(start.items,[]);
  await check({list,act,mode,turn,item,hint,run,dir,deny});
}));
