'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sign,verify}=require('../relay-workflow');
const {createAiDelegation}=require('../ai-delegation');

test('only the local Relay workflow is independent of generic CLI quotas',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-policy-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const key=randomUUID();
  const del=createAiDelegation({baseDir:root});
  del.saveConfig({mode:'auto',allowedAgents:['agy'],maxCallsPerSession:3,maxCallsPerDay:3});
  const body={caller:'ai',agent:'agy',question:'토의',workflowId:randomUUID(),issuedAt:Date.now(),allowReadTools:false};
  const proof=sign(key,body);
  const relay=verify(key,body,proof);
  assert.equal(relay,true);
  for(const patch of [{agent:'codex'},{issuedAt:0},{question:'다른 요청'},{allowReadTools:true}]){
    const data={...body,...patch};
    assert.equal(verify(key,data,proof),false);
  }
  for(let i=0;i<3;i++)del.recordCall('default');
  assert.equal(del.evaluatePolicy(body).code,'session-limit-reached');
  assert.equal(del.evaluatePolicy({...body,sessionKey:'other'}).code,'daily-limit-reached');
  for(let i=0;i<25;i++)assert.equal(del.evaluatePolicy({...body,relay}).ok,true);
  assert.equal(del.evaluatePolicy({...body,relay,depth:1}).ok,false);
  del.saveConfig({relay:{mode:'confirm',allowedAgents:['agy']}});
  assert.equal(del.evaluatePolicy({...body,relay}).requireApproval,true);
  assert.equal(del.evaluatePolicy({...body,agent:'claude',relay}).code,'agent-not-allowed');
  assert.equal(del.getConfig().mode,'auto');
  assert.equal(del.getConfig().maxCallsPerSession,3);
  del.saveConfig({relay:{mode:'off',allowedAgents:[]}});
  assert.equal(del.evaluatePolicy({...body,relay}).code,'delegation-disabled');
  assert.equal(del.getPublicState().dailyCount,3);
});

test('sidechat checks the local Relay signature before using the separate policy',async t=>{
  const {createSessionRoutes}=require('../routes-sessions');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-route-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const key=randomUUID(),seen=[];
  const aiDelegation={evaluatePolicy({relay}){
    seen.push(!!relay);
    return {ok:false,code:'test-only'};
  }};
  const hub={baseDir:root,claudeDir:root,config:{},terms:new Map(),index:{docs:new Map()},
    aiDelegation,localToken:()=>key};
  const routes=createSessionRoutes(hub,null,assert.fail);
  const url=new URL('http://127.0.0.1:7777/api/transcript/sidechat');
  const body={caller:'ai',agent:'agy',question:'테스트',workflowId:randomUUID(),issuedAt:Date.now(),allowReadTools:false};
  async function check(proof,remoteAddress='127.0.0.1'){
    const req={method:'POST',socket:{remoteAddress,localPort:7777},headers:{host:url.host,'x-relay-workflow':proof}};
    await routes.handleSessionRoutes(url.pathname,url,req,{},async()=>({...body,relay:true}),
      (_,status)=>assert.equal(status,403),()=>true);
  }
  await check(sign(key,body));
  await check(undefined);
  await check(sign(randomUUID(),body));
  await check(sign(key,body),'192.0.2.5');
  assert.deepEqual(seen,[true,false,false,false]);
});
