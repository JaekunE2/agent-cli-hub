'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {progressTranscript}=require('../chat-progress-transcript');
const {appendProgress}=require('../chat-progress-prompt');
const id='a'.repeat(24);
const line='[[HUB_PROGRESS|'+id+'|34|[Build] 대기 메시지 15개 확인 [1/2]]]';

test('automatic continuations do not leak stale SMART reports or attribute them to a new request',()=>{
  const events=[];
  const doc={id:'demo',agent:'codex',_codexTurn:'turn'};
  const stream=progressTranscript(doc,(_,key,event,info)=>events.push([key,event,info?.percent]));
  assert.equal(stream.user(appendProgress('원문',id,'setup')),'원문');
  assert.equal(stream.assistant(line),'');
  assert.deepEqual(events.at(-1),[id,'report',34]);
  stream.finish('done',true);
  const n=events.length;
  doc._codexTurn='automatic';
  assert.equal(stream.assistant(line),'');
  assert.equal(stream.assistant('앞\r\n'+line+'\r\n뒤'),'앞\r\n뒤');
  assert.equal(events.length,n);
  const next='b'.repeat(24);
  stream.user(appendProgress('질문',next,'tag'));
  assert.equal(stream.assistant(line+'\n내용'),'내용');
  assert.deepEqual(events.slice(n),[[next,'running',undefined]]);
});

test('retain user text, code fences, prose and invalid examples',()=>{
  const stream=progressTranscript({},assert.fail);
  assert.equal(stream.user(line+'\n이 문구는 무엇인가요?'),line+'\n이 문구는 무엇인가요?');
  for(const s of ['예시 '+line,line+' 예시','~~~text\n'+line+'\n~~~',
    '\x60\x60\x60\n'+line+'\n\x60\x60\x60',line.replace('|34|','|101|'),line.slice(0,30)]){
    assert.equal(stream.assistant(s),s);
  }
  assert.equal(stream.agy({status:'DONE'},line+'\n내용'),'내용');
});
