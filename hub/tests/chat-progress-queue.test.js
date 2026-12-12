'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {createChatProgress}=require('../chat-progress');
const {createStructuredChat}=require('../structured-chat');

test('로컬 대기열은 실제 실행 시 설정을 읽고 분기·예약에는 원래 대화의 SMART를 상속하지 않는다', {timeout:7000},async t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-smart-queue-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir}, p=hub.chatProgress=createChatProgress(hub);
  const calls=[], gates=Array.from({length:4},()=>Promise.withResolvers());
  const chats=hub.structuredChat=createStructuredChat(hub,{
    accounts:()=>[{id:'test'}],
    async run(chat,prompt,c) {
      const n=calls.push(!!c.progressInstruction)-1;
      const request=c.progressInstruction?.match(/SMART (\w+)/)[1];
      if(request)c.delta(`[[HUB_PROGRESS|${request}|70|점검]]\n`);
      await gates[n]?.promise;
      if(request)c.delta(`[[HUB_PROGRESS|${request}|100|검증]]\n`);
      c.finishText('대답');
    }
  });
  const {id}=chats.create({agent:'local',cwd:baseDir,account:'test'});
  const ref={sessionId:id};
  chats.send(chats.load(id),{text:'처음',revision:0});
  await new Promise(setImmediate);
  chats.queue(id,{text:'꺼진 상태에서 예약'});
  p.view(ref,true);
  gates[0].resolve();
  await chats.wait(id);
  assert.deepEqual(calls,[false,true]);
  assert.equal(p.view(ref).recent[0].percent,70);
  chats.queue(id,{text:'켜진 상태에서 예약'});
  p.view(ref,false);
  gates[1].resolve();
  await chats.wait(id);
  assert.deepEqual(calls,[false,true,false]);
  gates[2].resolve();
  await chats.wait(id);
  assert.equal(p.view(ref,true).currentId,null);
  assert.equal(p.view(ref).recent.length,1);
  assert.equal(p.view(ref).recent[0].percent,100);
  const branch=chats.fork(chats.load(id),{action:'fork',index:3,revision:6});
  assert.equal(p.view({sessionId:branch.id}).enabled,false);
  chats.send(chats.load(id),{text:'예약',revision:6},'schedule:demo');
  gates[3].resolve();
  await chats.wait(id);
  assert.deepEqual(calls,[false,true,false,false]);
  assert.equal(p.view(ref).recent.length,1);
});
