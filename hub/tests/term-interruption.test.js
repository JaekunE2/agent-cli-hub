'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interruptWrite,observeInterrupt,directOutcome}=require('../term-interruption');
const {writeInteractiveTerm}=require('../interactive-term-input');
const busy={status:'busy',agent:'claude'};
function prepare(fields={}){
  const t={exited:null,lastInputAt:10,proc:{write:async()=>({ok:true})}};
  const hub={termInfo:()=>({...busy,...fields})};
  return {t,hub};
}
function idle(t,more={},at){
  const info={status:'idle',...more};
  observeInterrupt(t,info,at);
  return info.turnStoppedAt;
}
test('Esc / Ctrl+C 중단은 입력 전달 성공과 대기 복귀 뒤 확인하고 다음 요청에서 초기화',async()=>{
  for(const key of ['\x1b','\x03']){
    const {t,hub}=prepare();
    assert.equal(await writeInteractiveTerm(hub,t,key),true);
    assert.equal(idle(t,busy),undefined);
    const at=idle(t);
    assert.ok(at);
    assert.equal(idle(t,{},at+60000),at);
    t.lastInputAt=at+1;
    assert.equal(idle(t),undefined);
  }
});
test('승인·메뉴·입력 실패와 계속 실행한 작업은 중단으로 오인하지 않는다',async()=>{
  for(const flags of [{status:'idle'},{needsInput:true},{startupBlock:'permission'}]){
    const {hub,t}=prepare(flags);
    assert.equal(interruptWrite(hub,t,'\x1b'),undefined);
  }
  const {hub,t}=prepare();
  t.proc.write=async()=>({ok:false});
  assert.equal(await writeInteractiveTerm(hub,t,'\x03'),false);
  assert.equal(idle(t),undefined);
  assert.equal(interruptWrite(hub,t,'\x1b[A'),undefined);
  interruptWrite(hub,t,'\x1b')();
  assert.equal(idle(t,{},Date.now()+16000),undefined);
});
test('이전 Codex 중단과 다른 세션·다음 입력의 직접 호출을 섞지 않는다',()=>{
  const {t}=prepare();
  const info={turnEndedAt:20,turnAborted:true,lastInputAt:11};
  assert.equal(idle(t,info),20);
  assert.equal(idle(t,{...info,lastInputAt:21}),undefined);
  directOutcome(info,{cancelled:true,startedAt:12});
  assert.equal(info.directOutcome,undefined);
  directOutcome(info,{cancelled:true,startedAt:25});
  assert.equal(info.directOutcome,'stopped');
  directOutcome(info,{status:'done',startedAt:26});
  assert.equal(info.directOutcome,'done');
});
test('중단 뒤 완료 웹훅을 발송하지 않고 다음 작업 완료와 구별한다',async()=>{
  const out=[];
  const hooks=require('../hub-webhooks').makeWebhookNotifier({slack:'https://hooks.slack.com/services/mock'},async (_,opts)=>{
    out.push(JSON.parse(opts.body).text);return {ok:true};
  });
  const emit=(status,more={})=>hooks.sample({terms:[{id:1,agent:'codex',status,exited:null,...more}]},{gpus:[]});
  emit('busy');
  emit('idle',{turnAborted:true,turnEndedAt:10});
  emit('busy');
  emit('idle',{turnAborted:true,turnEndedAt:10,lastInputAt:11});
  emit('busy');
  emit('idle',{turnStoppedAt:17});
  assert.equal(out.length,3);
  assert.match(out[0],/작업 중단/);
  assert.match(out[1],/작업 완료/);
  assert.match(out[2],/작업 중단/);
});
