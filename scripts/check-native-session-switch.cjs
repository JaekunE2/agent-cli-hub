'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const sid=randomUUID(),alt=randomUUID();
async function cases({h,key,dir,work,relay}){
  const post=async(b,status=409)=>{
    const r=await h.api('switch',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(b)});
    const out=await r.json();a.equal(r.status,status,out.error||out.code);
    a.ok(!JSON.stringify(out).includes('mock-profile-secret'));
    return out;
  };
  const req={sessionId:sid,termId:'120',account:'backup',model:'opus',effort:'high',openMode:'dashboard'};
  const url='/api/switch';
  const file=work+'/switch.log';
  await relay('readonly',req,403,url);
  for(const extra of [{termId:121},{expectedStartedAt:11},{force:true},{interrupt:true},
      {sessionId:randomUUID()},{account:'unknown'},{model:'--invalid'},{cwd:work}]){
    await post({...req,...extra});
  }
  a.equal(fs.existsSync(file),false);
  const result=await relay('full',req,200,url);
  a.equal(result.ok,true);
  a.equal(result.term.id,'120');
  a.equal(result.term.sessionId,sid);
  a.ok(result.term.startedAt>10);
  a.ok(!result.account&&!result.term.account&&!result.term.pid&&!result.term.cwd);
  a.equal(result.term.model,'opus');
  a.equal(result.term.effort,'high');
  const call=async(op,expected,status=200)=>{
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/lifecycle',{
      method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({hostPid:h.id.ptyPid,id:'120',op,expected})});
    a.equal(r.status,status,op);
    return r.json();
  };
  const {generation,wakeId}=await call('inspect');
  a.ok(wakeId&&generation);
  const receipt={generation,wakeId,sessionId:sid};
  for(let i=0;i<2;i++)a.equal((await call('wake-status',receipt)).ready,true);
  for(const change of [{wakeId:randomUUID()},{generation:generation-1},{sessionId:alt}])
    await call('wake-status',{...receipt,...change},409);
  a(!JSON.stringify(result).includes(wakeId));
  const same=await post(req,200);
  a.equal(same.existing,true);
  a.equal(same.account.id,'backup');
  await post({...req,account:'default',expectedStartedAt:10});
  const log=()=>fs.readFileSync(file,'utf8').trim().split(/\r?\n/);
  a.deepEqual(log(),['alternate']);
  const keep={...req,keepAccount:true,account:'default',requestedAgent:'claude',expectedSessionId:sid,
    expectedStartedAt:result.term.startedAt,model:'sonnet',effort:'medium'};
  for(const extra of [{expectedStartedAt:10},{expectedSessionId:alt},{requestedAgent:'codex'},{termId:''}]){
    await post({...keep,...extra});
  }
  const changed=await post(keep,200);
  a.equal(changed.term.model,'sonnet');
  a.equal(changed.term.effort,'medium');
  a.equal(changed.term.sessionId,sid);
  a.equal(changed.account.id,'backup');
  for(let i=0;i<50&&log().length<2;i++)await new Promise(r=>setTimeout(r,40));
  a.deepEqual(log(),['alternate','alternate']);
  a.ok(fs.readFileSync(work+'/model.log','utf8').includes('--model sonnet --effort medium'));
  const closed=await post({sessionId:alt,account:'default'},200);
  a.equal(closed.term.sessionId,alt);
  a.equal((await post({sessionId:alt,account:'default'},200)).term.id,closed.term.id);
  const sleep=JSON.parse(fs.readFileSync(dir+'/data/terms-sleep-0.json','utf8'));
  a.ok(!sleep.terms.some(t=>t.sessionId===sid));
  await require('./native-session-switch-profile.cjs').check(dir,post,relay,work);
  console.log('PASS session-switch scope, idle restoration, role, stale generation, selected profile and duplicate checks');
}
cases.seed=ctx=>require('./native-session-switch-seed.cjs')({...ctx,sid,alt});
cases.relay=true;
require('./check-native-session-isolation.cjs')(cases);
