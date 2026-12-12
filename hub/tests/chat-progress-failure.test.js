'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {createChatProgress}=require('../chat-progress');
const {createStructuredChat}=require('../structured-chat');

for (const agent of ['claude','codex','agy','cursor','local']) {
  test(`${agent} · 100% 신호 뒤 실패·중단·미해결 검증은 완료로 표시하지 않는다`,{timeout:7500},async t=>{
    const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-smart-stop-'));
    t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
    const hub={baseDir};
    const p=hub.chatProgress=createChatProgress(hub);
    const ready=Promise.withResolvers();
    const release=Promise.withResolvers();
    const service={
      accounts:()=>[{id:'test'}],
      async run(chat,prompt,c) {
        const key=c.progressInstruction.match(/SMART (\w+)/)[1];
        const text=chat.messages.at(-1).text;
        c.delta(`[[HUB_PROGRESS|${key}|59|작업 중]]\n`);
        c.delta(`[[HUB_PROGRESS|${key}|100|완료]]\n응답`);
        if(text==='failed') throw new Error('응답 실패');
        if(text==='stopped'){
          c.onStop(release.resolve);
          ready.resolve();
          await release.promise;
          return;
        }
        c.tool('test','running');
        c.tool('test','failed','검사 실패');
        if(text==='done'){
          c.tool('test','running');
          c.tool('test','done');
        }
      }
    };
    const chats=hub.structuredChat=createStructuredChat(hub,service);
    const {id}=chats.create({agent,cwd:baseDir,account:'test'});
    const ref={sessionId:id};
    p.view(ref,true);
    for (const text of ['failed','stopped','unverified','done']){
      const chat=chats.load(id);
      chats.send(chat,{text,revision:chat.messages.length});
      if (text==='stopped') {
        await ready.promise;
        chats.stop(chats.load(id));
      }
      await chats.wait(id);
      const now=p.view(ref).recent[0];
      assert.equal(now.status,text);
      assert.equal(now.percent,text==='done'?100:59);
      assert.doesNotMatch(chats.load(id).messages.at(-1).text,/HUB_PROGRESS/);
    }
    assert.equal(new Set(p.view(ref).recent.map(r=>r.requestId)).size,4);
  });
}
