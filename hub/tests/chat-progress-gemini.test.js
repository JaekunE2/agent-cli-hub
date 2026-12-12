'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createChatProgress } = require('../chat-progress');
const { createGeminiChat } = require('../gemini-chat');
const { generateGemini } = require('../gemini-generate');

test('Gemini OFF는 단일 응답, ON은 유니코드 SSE, 중간 보고·추론 분리·종료 확인', async t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-smart-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir,geminiAccounts:()=>[{id:'x',apiKey:()=>true}]};
  const p=hub.chatProgress=createChatProgress(hub);
  const turn=(text,finishReason)=>({candidates:[{content:{parts:[{text}]},finishReason}]});
  let count=0;
  async function fetcher(url,opts){
    const body=JSON.parse(opts.body);
    count++;
    if (count===1) {
      assert.ok(!body.systemInstruction && url.endsWith(':generateContent'));
      return Response.json(turn('first','STOP'));
    }
    assert.ok(url.endsWith(':streamGenerateContent?alt=sse'));
    const id=body.systemInstruction.parts[0].text.match(/SMART (\w+)/)[1];
    const signal=`[[HUB_PROGRESS|${id}|`;
    const events=[{candidates:[{content:{parts:[{text:signal+'55|hidden]]\n',thought:true}]}}]},
      turn(signal.slice(0,9)), turn(signal.slice(9)+'35|확인]]\n'), turn(signal+'100|완료]]\n성공',count===2?'STOP':'MAX_TOKENS')];
    const bytes=Buffer.from(events.map(event=>'data: '+JSON.stringify(event)+'\r\n\r\n').join(''));
    return new Response(new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close();}}));
  }
  const chat=hub.geminiChat=createGeminiChat(hub,options=>generateGemini({...options,fetcher}));
  const {id}=chat.create({account:'x',cwd:baseDir});
  await chat.send(chat.load(id),{text:'first',revision:0});
  const key={sessionId:id};
  p.view(key,true);
  const view=await chat.send(chat.load(id),{text:'질문',revision:2});
  assert.equal(view.messages.at(-1).text,'성공');
  assert.deepEqual(p.view(key).recent[0].history.map(r=>r.percent),[35,100]);
  await assert.rejects(chat.send(chat.load(id),{text:'2',revision:4}));
  assert.equal(p.view(key).recent[0].status,'failed');
  assert.equal(p.view(key).recent[0].percent,35);
  assert.equal(count,3);
});
test('Gemini 요청 중단은 100% 후보를 확정하지 않는다', async t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-smart-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir,geminiAccounts:()=>[{id:'x',apiKey:()=>true}]};
  const p=hub.chatProgress=createChatProgress(hub), controller=new AbortController();
  const chat=hub.geminiChat=createGeminiChat(hub,async ({instruction,onText,signal})=>{
    const id=instruction.match(/SMART (\w+)/)[1];
    onText(`[[HUB_PROGRESS|${id}|49|진행 중]]\n[[HUB_PROGRESS|${id}|100|완료]]\n최종`);
    controller.abort();
    signal.throwIfAborted();
  });
  const {id}=chat.create({account:'x',cwd:baseDir});
  const key={sessionId:id};
  p.view(key,true);
  await assert.rejects(chat.send(chat.load(id),{text:'중지',revision:0},{signal:controller.signal}),{name:'AbortError'});
  const row=p.view(key).recent[0];
  assert.equal(row.status,'stopped');
  assert.equal(row.percent,49);
  assert.equal(chat.load(id).contents.length,0);
});
