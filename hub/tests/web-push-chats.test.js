'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGeminiChat}=require('../gemini-chat');
const {createStructuredChat}=require('../structured-chat');
const {subscription,fixture}=require('./web-push-fixture');

async function setup(t){
  const notices=[], device=subscription();
  const box=fixture(async(_,req)=>{
    notices.push(device.decrypt(req.body));
    return new Response('',{status:201});
  });
  t.after(box.close);
  await box.call('subscribe',device.sub,(await box.call()).publicKey);
  const hub={baseDir:box.dataDir,sessionPush:box.push};
  return {hub,notices};
}

test('local API turns only push non-sensitive status after a saved reply or an input request',async t=>{
  const {hub,notices}=await setup(t);
  const chats=createStructuredChat(hub,{
    accounts:()=>[{id:'test'}],
    async run(chat,text,control){
      if(text==='fail')throw Error('private error');
      if(text==='stop')return 'stopped';
      if(text==='prompt')await control.ask('private input',[{value:'yes'}],'no');
      control.finishText('private reply');
    }
  });
  const {id}=chats.create({agent:'local',cwd:hub.baseDir,account:'test'});
  const send=async(text,origin)=>{
    const chat=chats.load(id);
    chats.send(chat,{text,revision:chat.messages.length},origin);
    await chats.wait(id);
  };
  await send('private');
  await send('fail');
  await send('stop');
  await send('hidden','schedule:123');
  const pending=send('prompt');
  await new Promise(r=>setImmediate(r));
  const current=chats.load(id);
  chats.answer(current,{promptId:chats.view(current).prompt.id,value:'yes'});
  await pending;
  assert.deepEqual(notices,['done','failed','stopped','waiting','done']
    .map(status=>({target:'structured:'+id,agent:'local',status})));
});

test('Gemini success and failure use the same target, internal jobs stay private',async t=>{
  const {hub,notices}=await setup(t);
  hub.geminiAccounts=()=>[{id:'fixture',apiKey:()=> 'test'}];
  let fails=false;
  const chats=createGeminiChat(hub,async()=>{
    if(fails)throw Error('private');
    return {role:'model',parts:[{text:'secret'}]};
  });
  const {id}=await chats.start({account:'fixture',text:'first',cwd:hub.baseDir});
  fails=true;
  await assert.rejects(chats.send(chats.load(id),{text:'second',revision:2}));
  await assert.rejects(chats.send(chats.load(id),{text:'third',revision:2},{origin:'dot'}));
  assert.deepEqual(notices,['done','failed'].map(status=>({target:'gemini:'+id,agent:'gemini',status})));
});
