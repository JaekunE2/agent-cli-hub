'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createChatProgress}=require('../chat-progress');
const {createStructuredChat}=require('../structured-chat');
const {extractProgress}=require('../chat-progress-prompt');

for(const agent of ['codex','claude','agy','cursor','local']) test(agent+' · 이어가는 API 대화에만 짧은 ID 사용',async t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'progress-provider-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir};
  const p=hub.chatProgress=createChatProgress(hub);
  const modes=[];
  const service={
    accounts:()=>[{id:'test'}],
    async run(chat,prompt,control){
      const {text,id}=extractProgress(prompt);
      assert.equal(text,'확인');
      const tag=control.progressInstruction;
      const current=tag.match(/SMART ([0-9a-f]{24})/)[1];
      if(agent==='local')assert.ok(!id);
      else{
        assert.equal(id,current);
        control.nativeId(chat.nativeId||'provider-id');
      }
      modes.push(tag.includes('HUB_PROGRESS')?'full':'short');
      control.finishText('[[HUB_PROGRESS|'+current+'|100|완료]]\n결과');
    }
  };
  const chats=hub.structuredChat=createStructuredChat(hub,service);
  const {id}=chats.create({agent,cwd:baseDir,account:'test'});
  p.view({sessionId:id},true);
  for(let i=0;i<3;i++){
    const chat=chats.load(id);
    if(i===2)chat.nativeId='different-id';
    chats.send(chat,{text:'확인',revision:chat.messages.length});
    await chats.wait(id);
    assert.equal(chats.load(id).messages.at(-1).text,'결과');
  }
  assert.deepEqual(modes,['full',agent==='local'?'full':'short','full']);
  assert.deepEqual(p.view({sessionId:id}).recent.map(r=>r.percent),[100,100,100]);
  for(const channel of ['direct','gemini']){
    for(let i=0;i<2;i++){
      const job=p.start({sessionId:id,agent,channel});
      assert.match(job.instruction,/For THIS request only:/);
      job.report(100,'검증');
      job.state('done',{final:true});
    }
  }
});
