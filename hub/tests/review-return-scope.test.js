'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');

test('후행 검토는 시작 전과 대기 중에 원래 세션과 실행을 확인한다',async t=>{
  t.mock.timers.enable({apis:['setInterval']});
  const term={id:'2',exited:null,startedAt:1000,sessionId:'first',cwd:process.cwd()};
  const pipes=[],seen=[];
  const hub={
    baseDir:process.cwd(),config:{},terms:new Map([['2',term]]),termSessionId:t=>t.sessionId,
    termInfo:t=>{seen.push(t);return {status:'busy'}},
    index:{get:()=>({msgs:[]}),docs:new Map()},projects:{hidden:()=>new Set()},
    aiDelegation:{
      getConfig:()=>({}),
      createPipeline:params=>{
        const pipe={...params,id:pipes.length,status:'waiting-turn'};
        pipes.push(pipe);
        return pipe;
      },
      getPipeline:id=>pipes[id],
      updatePipeline:(id,attrs)=>Object.assign(pipes[id],attrs)
    }
  };
  const routes=createSessionRoutes(hub,null,assert.fail);
  const send=async(changes={},path='/api/delegation/after')=>{
    const payload={question:'검토',termId:'2',expectedStartedAt:1000,sessionId:'first',includeApi:false,...changes};
    let result;
    await routes.handleSessionRoutes(path,new URL(path,'http://localhost'),{method:'POST'},{},
      async()=>payload,(_,status,body)=>{result={status,body}},()=>true);
    return result;
  };
  for(const change of [{expectedStartedAt:999},{sessionId:'other'},{termId:'99'}]){
    assert.equal((await send(change)).status,409);
    assert.equal((await send({...change,reviewWithMain:true,callId:'dc-old'},'/api/transcript/sidechat')).status,409);
  }
  assert.equal(pipes.length,0);
  assert.equal((await send()).status,200);
  assert.equal(pipes[0].expectedStartedAt,1000);
  t.mock.timers.tick(1500);
  assert.equal(seen.length,1);
  term.sessionId='other';
  t.mock.timers.tick(1500);
  assert.equal(pipes[0].status,'error');
  assert.equal(seen.length,1);
  term.sessionId='first';
  assert.equal((await send()).status,200);
  hub.terms.set('2',{...term});
  t.mock.timers.tick(3000);
  assert.equal(pipes[1].status,'error');
  assert.equal(seen.length,1);
});
