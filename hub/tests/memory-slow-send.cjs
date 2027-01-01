'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pause=require('node:timers/promises').setTimeout;
require('./phase-fixture.cjs')(dir=>{
  fs.mkdirSync(path.join(dir,'.agent-cli-hub'),{recursive:true});
  const data=require('./memory-fixture.cjs')(dir);
  fs.writeFileSync(dir+'/data/shared-library.json','{"recall":false}');
  return data;
},async ctx=>{
  const {dir,post,data}=ctx;
  const request=async(action,body)=>{
    const r=await post('project-memory',{action,cwd:data.cwd,...body});
    a.equal(r.status,200);return r.json();
  };
  const note=await request('save',{text:'루프 전략은 기각하기로 했습니다. 이유는 비용입니다.'});
  await request('auto',{enabled:true});
  const base=path.join(dir,'.agent-cli-hub','Project Memory');
  const page=fs.globSync('*/'+note.id,{cwd:base});
  a.equal(page.length,1);
  const folder=path.dirname(path.join(base,page[0]));
  a.ok(fs.realpathSync.native(folder).startsWith(fs.realpathSync.native(dir)+path.sep));
  // Cold indexing must skip unreadable notes before reaching the relevant one.
  for(let i=0;i<2048;i++){
    const file='2099-12-31T00-00-00.000Z-'+i.toString(16).padStart(36,'0')+'.md';
    fs.writeFileSync(path.join(folder,file),Buffer.from([255]),{flag:'wx'});
  }
  const duration=[];
  ctx.post=async(route,...args)=>{
    const start=performance.now(),r=await post(route,...args);
    if(route==='term/send')duration.push(Math.round(performance.now()-start));
    return r;
  };
  await require('./memory-terminal.cjs')(ctx,async({send})=>{
    const first=await send('루프 전략 첫 질문');
    a.equal(first.split('루프 전략 첫 질문').length,2);
    a.doesNotMatch(first,/Hub memory/);
    a.ok(duration[0]>=140,'sample did not reach recall timeout');
    for(let i=0;i<10;i++){
      await pause(420);
      const result=await send('루프 전략 후속 '+i);
      if(result.includes('Hub memory')){
        a.match(result,/기각된 결정.*비용/);
        console.log('PASS input delivered once during cold lookup, recall restored',duration,'ms');
        return;
      }
    }
    a.fail('recall did not recover');
  });
}).catch(e=>{console.error(e);process.exitCode=1});
