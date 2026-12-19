'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {appendProgress,extractProgress,progressInstruction}=require('../chat-progress-prompt');
const {unwrapChatPrompt}=require('../project-prompt');
const {progressTranscript}=require('../chat-progress-transcript');
const id='1a2b'.repeat(6);

test('SMART 구형·최초·후속 표식을 구분하고 원문과 잘못된 표식은 그대로 둔다',()=>{
  const tag='[Hub SMART '+id+']';
  const first=progressInstruction(id,'setup');
  assert.ok(first.includes('later requests'));
  assert.ok(first.includes('[Analysis]'));
  const legacy=first.replace(/Start each status.*?Give a separate/,'Give a separate');
  assert.deepEqual(extractProgress('요청 '+legacy),{text:'요청',id});
  assert.equal(progressInstruction(id,'tag'),tag);
  const old=progressInstruction(id);
  assert.ok(old.includes('For THIS request only:'));
  for(const mode of ['single','setup','tag','agy-tag']){
    const text='한글 😎\n  '+tag+' 예시\n';
    const sent=appendProgress(text,id,mode);
    assert.deepEqual(extractProgress(sent),{text,id});
    assert.equal(unwrapChatPrompt(sent),text);
    assert.equal(appendProgress(text,id,mode).split('\n').length,text.split('\n').length);
  }
  for(const suffix of [tag+' 인용',tag.slice(1),tag.replace('1','x'),first.slice(0,-2),old+' ...']){
    const text='원문 '+suffix;
    assert.deepEqual(extractProgress(text),{text});
  }
});

test('후속 표식의 진행률은 자기 요청에만 반영하고 실제 답변은 보존한다',()=>{
  const events=[];
  const s=progressTranscript({id:'chat'},(_,request,status)=>events.push([request,status]));
  assert.equal(s.user(appendProgress('다음',id,'tag')),'다음');
  const line=n=>'[[HUB_PROGRESS|'+n+'|50|작업 중]]';
  assert.equal(s.assistant(line('a'.repeat(24))+'\n'+line(id)+'\n실제 내용'),'실제 내용');
  s.finish('done',true);
  assert.deepEqual(events,[[id,'running'],[id,'report'],[id,'done']]);
});
