'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,jobs})=>{
  const totals=await p.evaluate(()=>{
    const cli=HUB_DIRECT_CLI;
    const fill=(id,n,total=n)=>cacheTranscript(id+':'+n,{
      total,base:total-n,etag:'window',rowRevision:'window',
      messages:Array.from({length:n},(_,i)=>({text:String(total-n+i)+':'+'.'.repeat(1000)}))
    });
    const count=()=>[chatTranscriptCache.size,[...chatTranscriptCache.values()].reduce((n,v)=>n+v.data.messages.length,0)];
    cli.setRemoteCalls('working',[{id:'active',jobId:'busy',status:'running'}],'busy');
    const keys=Array.from({length:48},(_,i)=>'sample:'+i);
    for(const key of keys){
      cli.setRemoteCalls(key,Array.from({length:20},(_,i)=>({id:key+i,status:'done',reply:'완료'})),key);
      fill(key,120);
    }
    const calls=()=>keys.reduce((n,k)=>n+cli.listCalls(k).length,0);
    const recent=[...count(),calls(),cli.remoteRevision(keys[0])];
    for(let n=120;n<2000;n+=160)fill('old',n,2000);
    fill('old',2000);
    const expanded=count();
    const tail=cachedTranscript('old',120).data;
    const latest=keys.at(-1);
    forgetTranscript(latest);
    const hidden=[cli.listCalls(latest).length,cli.remoteRevision(latest),chatTranscriptCache.has(latest+':120')];
    for(let i=0;i<12;i++)fill('large'+i,2000);
    cli.setRemoteCalls('heavy',Array.from({length:30},(_,i)=>({id:'h'+i,status:'done',reply:'a'.repeat(150000)})),'heavy');
    cli.setRemoteCalls('current',[],'new');
    const large=count();
    cacheTranscript('metadata:1',{total:1,messages:[{text:'ok',workResult:{files:[{path:'x',refs:[{id:'x'.repeat(4200000)}]}]}}]});
    fill('next',1);
    return {recent,expanded,hidden,large,metadata:chatTranscriptCache.has('metadata:1'),heavy:cli.listCalls('heavy').length,
      active:cli.hasRunning('working'),tail:[tail.base,tail.messages.length,!!tail.etag,!!tail.rowRevision]};
  });
  assert.deepEqual(totals.recent,[12,1440,240,'']);
  assert.deepEqual(totals.expanded,[12,3320]);
  assert.deepEqual(totals.tail,[1880,120,false,false]);
  assert.deepEqual(totals.hidden,[0,'',false]);
  assert.ok(totals.large[1]<=6200);
  assert.equal(totals.metadata,false);
  assert.equal(totals.heavy,0);
  assert.equal(totals.active,true);
  assert.equal(jobs.length,0);
  console.log('PASS bounded session and direct caches, live jobs and scoped eviction');
}).catch(e=>{console.error(e);process.exitCode=1});
