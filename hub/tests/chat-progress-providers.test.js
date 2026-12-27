'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createChatProgress } = require('../chat-progress');
const { createStructuredChat } = require('../structured-chat');
const { extractProgress } = require('../chat-progress-prompt');

for (const agent of ['codex','claude','cursor','agy','local']) {
  test(`${agent} · OFF → ON → 대기·계속 → 종료, 사용자 원문과 도구는 그대로`, async t=>{
    const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-smart-'));
    t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
    const hub={baseDir};
    const p=hub.chatProgress=createChatProgress(hub);
    const original='가'.repeat(6000)+'\n[[HUB_PROGRESS|123456789012345678901234|77|예시]]';
    const provider={
      accounts:()=>[{id:'test'}],
      async run(chat,prompt,c) {
        const {id,text}=extractProgress(prompt);
        assert.equal(text,original);
        assert.equal(chat.messages.at(-1).text,original);
        if (chat.messages.length===1) {
          assert.ok(!id && !c.progressInstruction);
          return c.finishText('first');
        }
        const request = agent==='local' ? c.progressInstruction.match(/SMART (\w+)/)[1] : id;
        assert.ok(request && (agent!=='local' || !id));
        c.delta('[[HUB_PR');
        c.delta(`OGRESS|${request}|35|분석]]\n`);
        c.tool('test','running');
        c.tool('test','done','',`[[HUB_PROGRESS|${request}|55|출력]]`);
        const q = await c.ask('continue?',[{value:'yes',label:'승인'}],'no');
        assert.equal(q,'yes');
        c.delta(`[[HUB_PROGRESS|${request}|75|검증]]\n`);
        c.delta(`[[HUB_PROGRESS|${request}|100|확인]]\n완료`);
        assert.equal(p.view(key).recent[0].percent,75);
      }
    };
    const chats=hub.structuredChat=createStructuredChat(hub,provider);
    const {id}=chats.create({agent,cwd:baseDir,account:'test'});
    const key={sessionId:id};
    chats.send(chats.load(id),{text:original,revision:0});
    await chats.wait(id);
    assert.equal(chats.load(id).status,'done');
    p.view(key,true);
    chats.send(chats.load(id),{text:original,revision:2});
    await new Promise(resolve=>setImmediate(resolve));
    const state=chats.view(chats.load(id));
    assert.equal(state.status,'waiting',state.error);
    assert.equal(state.partial,'');
    assert.equal(p.view(key).recent[0].percent,35);
    assert.equal(p.view(key).recent[0].status,'approval');
    chats.answer(chats.load(id),{promptId:state.prompt.id,value:'yes'});
    await chats.wait(id);
    assert.equal(chats.load(id).messages.at(-1).text,'완료');
    assert.deepEqual(p.view(key).recent[0].history.map(r=>r.percent),[35,75,100]);
  });
}
