'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
require('./phase-fixture.cjs')(require('./schedule-legacy-seed.cjs'),async f=>{
  const {initial,read}=f.data;
  const headers={'x-token':fs.readFileSync(f.dir+'/.token','utf8'),'content-type':'application/json'};
  const list=await (await f.server.api('schedules')).json();
  a.equal(list.capabilities.automaticVerification,false);
  for(const cli of list.capabilities.cli)a.equal(cli.fallbackAccounts,false);
  a.equal(list.items[0].lastRun.targetSnapshot.usedFallback,true);
  a.equal(list.items[1].lastRun.verificationStatus,'pass');
  a.deepEqual(read(),initial);
  for(const index of [0,1,4]){
    const old=initial.schedules[index],route='schedules/'+old.id;
    a.equal(list.items.find(i=>i.id===old.id).settingsReviewRequired,true);
    const post=async(action,body,status,code)=>{
      const r=await f.post(route+'/'+action,body);
      a.equal(r.status,status,action);
      if(code)a.equal((await r.json()).code,code);
    };
    const patch=async(body,status)=>{
      const res=await f.server.api(route,{method:'PATCH',headers,body:JSON.stringify(body)});
      const value=await res.json();
      a.equal(res.status,status,value.code||'PATCH');
      return value.item;
    };
    const before=read();
    await post('run',{revision:1,requestId:randomUUID()},400,'CAPABILITY_UNSUPPORTED');
    a.deepEqual(read(),before);
    const active=old.state==='active',revision=active?2:1;
    if(active)await post('pause',{revision:1},200);
    const paused=read();
    await post('resume',{revision},400,'CAPABILITY_UNSUPPORTED');
    const target={...old.target};delete target.fallbackAccountId;
    const edit={revision,target,verification:null};
    await patch({revision,name:'Rename only'},400);
    await patch(edit,409);
    await patch({...edit,replaceUnsupported:true,revision:99},409);
    a.deepEqual(read(),paused);
    const next=await patch({...edit,replaceUnsupported:true},200);
    a.equal(next.state,'paused');
    a.equal(next.target.accountId,old.target.accountId);
    a.equal(next.target.fallbackAccountId,undefined);
    a.equal(next.verification,undefined);
    a.equal(next.prompt,old.prompt);
    if(index===4)await post('resume',{revision:next.revision},400,'TARGET_UNAVAILABLE');
    a.deepEqual(read().runs,initial.runs);
    a.equal(fs.existsSync(f.dir+'/ran.txt'),false);
  }
  console.log('PASS each old setting protected, explicit conversion only, missing account rejected, prior results preserved');
},{schedules:true}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
