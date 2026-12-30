'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const sha=s=>createHash('sha256').update(s).digest('hex');
async function cases({h,key,dir,work,post,relay}){
  const t=await post({cwd:work});
  a.ok(t.pid&&t.sessionId&&t.startedAt);
  const req={pid:t.pid,expectedConsolePid:t.pid,expectedSessionId:t.sessionId,
    expectedStartedAt:t.startedAt,deliveryId:randomUUID(),text:'mock console line'};
  const call=async(route,b,status=200)=>{
    const r=await h.api('console/'+route,b?{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(b)}:{});
    const data=await r.json();a.equal(r.status,status,data.code||route);return data;
  };
  const frame=await call('read?pid='+t.pid);
  a.ok(Array.isArray(frame.lines));
  a.ok(!frame.cwd&&!frame.pid&&!frame.account);
  const search=async screens=>{
    const r=await h.api('search?q=SyntheticWindowProof&screens='+screens);
    a.equal(r.status,200);
    return (await r.json()).screens;
  };
  a.deepEqual(await search(0),[]);
  let hit;
  for(let i=0;!hit&&i<12;i++){
    [hit]=await search(1);
    if(!hit)await new Promise(done=>setTimeout(done,70));
  }
  a.equal(hit?.id,t.pid);
  a.match(hit.hits[0].text,/SyntheticWindowProof/);
  a.ok(!Object.hasOwn(hit,'cwd')&&!Object.hasOwn(hit,'sessionId'));
  for(const invalid of [{expectedConsolePid:t.pid+1},{expectedStartedAt:t.startedAt+1},{id:t.id},
      {expectedWindowId:'912'},{expectedSessionId:randomUUID()}]){
    const refusal=await call('send',{...req,...invalid,deliveryId:randomUUID()},409);
    a.equal(refusal.code,'SESSION_CHANGED');a.equal(refusal.delivery,'not-sent');
  }
  await call('send',{pid:t.pid,text:'missing binding'},409);
  const path='/api/console/send';
  await relay('readonly',req,403,path);
  a.equal((await relay('full',req,200,path)).ok,true);
  a.equal((await call('send',req)).replayed,true);
  const hash=sha('console:'+JSON.stringify(req,Object.keys(req).sort()));
  const compact={deliveryId:req.deliveryId,receiptDigest:sha('receipt-v1:console:'+hash)};
  a.equal((await call('delivery?poll=1',compact)).replayed,true);
  a.equal((await call('send',{...req,text:'other'},409)).code,'DELIVERY_CONFLICT');
  const log=fs.readFileSync(dir+'/data/terminal-receipts/'+sha(req.deliveryId)+'.json','utf8');
  a.ok(!log.includes(req.text));
  fs.writeFileSync(dir+'/data/workspace-contexts.json','{');
  const result=await call('send',{...req,deliveryId:randomUUID()},409);
  a.equal(result.code,'WORKSPACE_CHANGED');
  await call('read?pid='+t.pid,null,409);
  console.log('PASS bound console read, role, owner, generation, receipt, folder and duplicate checks');
}
cases.seed=({dir})=>{
  const file=dir+'/claude.cmd';
  const script=fs.readFileSync(file,'utf8').replace('@echo off','@echo off\r\necho SyntheticWindowProof');
  fs.writeFileSync(file,script);
};
cases.relay=true;
require('./check-native-session-isolation.cjs')(cases);
