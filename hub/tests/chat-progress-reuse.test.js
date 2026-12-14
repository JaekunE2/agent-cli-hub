'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createChatProgress}=require('../chat-progress');

function setup(t){
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-compact-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const term={id:'1',startedAt:1,meta:{}}, doc={};
  const hub={baseDir,terms:new Map([['1',term]]),agentOf:()=>'codex',index:{get:()=>doc}};
  const ref={termId:'1'};
  let p=createChatProgress(hub);
  p.view(ref,true);
  const send=(short,agent='codex',report=true)=>{
    const job=p.prepare(term,'테스트',agent);
    if (short && agent==='agy') {
      assert.ok(job.text.includes('[[HUB_PROGRESS|'+job.id+'|N|status]]'));
      assert.ok(job.text.length<220);
    } else assert.equal(job.text==='테스트 [Hub SMART '+job.id+']',short);
    if(report)p.change(p.view(ref).key,job.id,'report',{percent:100,message:'확인'});
    job.state('done',{final:true});
    return job;
  };
  return {term,doc,ref,send,p,restore(){p=createChatProgress(hub);}};
}

test('신호가 확인되면 세션 연결과 Hub 재시작 뒤에도 짧은 표식만 보낸다', t=>{
  const {term,send,restore}=setup(t);
  const first=send(false);
  term.meta.sessionId='native';
  assert.notEqual(first.id,send(true).id);
  restore();
  send(true);
  send(true,'codex',false);
  send(false);
  send(true);
});

test('모델·터미널·세션 변경, 요약, OFF 후 재활성화에서만 규칙을 다시 알려준다', t=>{
  const {term,doc,ref,send,p}=setup(t);
  term.meta.sessionId='a';
  for(const change of [()=>term.meta.model='new',()=>term.startedAt++,()=>doc._smartReset=15,()=>{
    p.view(ref,false);
    assert.equal(p.prepare(term,'원문','codex'),undefined);
    p.view(ref,true);
  },()=>{term.meta.sessionId='b';p.view(ref,true);}]){
    send(false);
    send(true);
    change();
  }
  send(false);
  send(false,'claude');
  send(true,'claude');
  send(false,'agy');
  send(true,'agy');
});

test('전송되지 않은 입력으로 규칙을 확인한 것으로 보지 않고 재전송에는 같은 표식을 사용한다',t=>{
  const {term,p,send}=setup(t);
  p.prepare(term,'실패','codex').state('failed');
  send(false);
  const next=send(true);
  term._lastSubmittedPrompt=next.text;
  assert.equal(p.prepare(term,'테스트','codex',{resend:true}).text,next.text);
});
