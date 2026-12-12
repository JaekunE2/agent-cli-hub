'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {deliver}=require('../structured-delivery');

function fixture(t,agent='local'){
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-delivery-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const calls=[];
  const create=()=>require('../structured-chat').createStructuredChat({baseDir},{
    accounts:()=>[{id:'a'},{id:'b'}],
    async run(chat,text,actions){calls.push(text);actions.finishText('answer');}
  });
  const chats=create();
  const {id}=chats.create({agent,cwd:baseDir,account:'a'});
  const send={action:'send',id,deliveryId:randomUUID(),revision:0,text:'one'};
  return {create,chats,calls,id,send};
}

test('concurrent model validation and a restart do not duplicate a turn',async t=>{
  const {chats,calls,create,send,id}=fixture(t);
  const servers={efforts:async()=>['high']};
  send.effort='high';
  const run=()=>deliver(chats,servers,chats.load(id),send);
  await Promise.all([run(),run()]);
  await chats.wait(id);
  const reopened=create();
  const view=await deliver(reopened,{},reopened.load(id),send);
  assert.equal(view.revision,2);
  assert.equal(view.receipts,undefined);
  assert.deepEqual(calls,['one']);
  await assert.rejects(runConflict(),/다른 전송/);
  function runConflict(){return deliver(reopened,{},reopened.load(id),{...send,quote:{index:0,text:'two'}});}
});
test('queued input is recorded once, including after execution or removal',async t=>{
  const {chats,calls,id,send,create}=fixture(t);
  const run=body=>deliver(chats,{},chats.load(id),body);
  const queued={...send,action:'queue',revision:1,text:'two',deliveryId:randomUUID()};
  const accepted=run(send);
  const first=run(queued);
  const duplicate=run(queued);
  const cancel={...queued,text:'three',deliveryId:randomUUID()};
  const third=run(cancel);
  chats.queue(id,{action:'queue-remove',queueId:chats.load(id).queue.at(-1).id});
  await Promise.all([accepted,first,duplicate,third]);
  while(chats.wait(id))await chats.wait(id);
  const reopened=create();
  for(const body of [queued,cancel])await deliver(reopened,{},reopened.load(id),body);
  assert.deepEqual(calls,['one','two']);
  assert.deepEqual(reopened.load(id).queue,[]);
});
test('a changed model and a restarted uncertain session cannot receive a delayed request',async t=>{
  const {chats,create,id,send,calls}=fixture(t);
  const servers={efforts:async()=>{
    chats.configure(id,{revision:0,serverId:'default',account:'b'});
    return ['high'];
  }};
  await assert.rejects(deliver(chats,servers,chats.load(id),{...send,effort:'high'}),/설정이 변경/);
  assert.equal(calls.length,0);
  await assert.rejects(deliver(chats,{},chats.load(id),send),/설정이 변경/);
  send.settingsRevision=chats.view(chats.load(id)).settingsRevision;
  const opened=deliver(chats,{},chats.load(id),send);
  const reopened=create();
  await assert.rejects(deliver(reopened,{},reopened.load(id),{...send,action:'queue',deliveryId:randomUUID()}),/이전 실행/);
  await opened;await chats.wait(id);
});
