'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {SearchIndex}=require('../searchindex');
const {createChatProgress}=require('../chat-progress');
const {randomUUID,createHash}=require('node:crypto');

test('Codex 단일 요청 색인 복원은 같은 실행에서 잘못 닫힌 항목만 복구한다',async t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'smart-turn-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const id=randomUUID(),file=path.join(baseDir,'rollout-old-'+id+'.jsonl');
  const term={id:'7',meta:{sessionId:id}},ref={termId:'7'};
  class Local extends SearchIndex {load(){}}
  const index=new Local(baseDir,baseDir,[]);
  const hub={baseDir,index,terms:new Map([['7',term]]),agentOf:()=>'codex'};
  const p=createChatProgress(hub);
  p.view(ref,true);
  const send=()=>p.prepare(term,'요청','codex');
  const a=send(),b=send();
  const book=path.join(baseDir,'data','chat-progress',createHash('sha256').update(id).digest('hex')+'.json');
  const saved=JSON.parse(fs.readFileSync(book));
  Object.assign(saved.recent[1],{startedAt:1,status:'stopped',endedAt:saved.recent[0].startedAt});
  fs.writeFileSync(book,JSON.stringify(saved));
  const active=createChatProgress(hub);
  index.onChatProgress=active.change;
  const view=()=>active.view(ref).recent;
  const event=(type,turn_id)=>({type:'event_msg',payload:{type,turn_id}});
  const line=(role,text)=>({type:'response_item',payload:{type:'message',role,content:[{type:'text',text}]}});
  const report=n=>line('assistant','[[HUB_PROGRESS|'+a.id+'|'+n+'|단계]]');
  const append=(...rows)=>fs.appendFileSync(file,rows.map(r=>JSON.stringify(r)+'\n').join(''));
  append(event('task_started','x'),line('user',a.text),line('user',b.text),report(98));
  index.docs.set(id,{file,_smart:{id:b.id},offset:fs.statSync(file).size});
  await index.updateFile(file);
  assert.deepEqual(view().map(r=>[r.status,r.percent]),[['running',null],['running',98]]);
  const next=active.prepare(term,'다음','codex');
  append(event('turn_aborted','x'),event('task_started','y'),line('user',next.text),report(99));
  await index.updateFile(file);
  assert.deepEqual(view().map(r=>r.status),['running','stopped','stopped']);
  assert.equal(view()[2].percent,98);
});

test('건너뛴 대기 항목 뒤에 숨은 기존 Codex 신호를 한 번만 복원한다',async t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'smart-skipped-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const id=randomUUID(),file=path.join(baseDir,'rollout-old-'+id+'.jsonl');
  const term={id:'7',meta:{sessionId:id}},ref={termId:'7'};
  class Local extends SearchIndex {load(){}}
  const index=new Local(baseDir,baseDir,[]);
  const hub={baseDir,index,terms:new Map([['7',term]]),agentOf:()=>'codex'};
  const p=createChatProgress(hub);
  p.view(ref,true);
  const first=p.prepare(term,'원래 요청','codex',{source:'direct'});
  first.state('failed');
  const retry=p.prepare(term,'추가 요청','codex',{source:'queued'});
  retry.state('failed');
  const saved=path.join(baseDir,'data','chat-progress',createHash('sha256').update(id).digest('hex')+'.json');
  const book=JSON.parse(fs.readFileSync(saved));
  for(const r of book.recent)delete r.reason;
  fs.writeFileSync(saved,JSON.stringify(book));
  const line=(role,text)=>JSON.stringify({timestamp:new Date().toISOString(),type:'response_item',
    payload:{type:'message',role,content:[{type:'text',text}]}})+'\n';
  fs.writeFileSync(file,line('user',first.text)+line('assistant','[[HUB_PROGRESS|'+first.id+'|65|확인]]'));
  await index.updateFile(file);
  term.meta.queuedChatReceipt={id:'queued',state:'skipped'};
  const restored=createChatProgress(hub);
  index.onChatProgress=restored.change;
  restored.view(ref);
  await index.updateFile(file);
  assert.equal(restored.view(ref).currentId,first.id);
  assert.equal(restored.view(ref).recent[1].percent,65);
  assert.equal(index.fileUpdates.size,0);
});
