'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createStructuredChat}=require('../structured-chat');
const {deliver}=require('../structured-delivery');
const {runScheduledChat}=require('../schedule-chat-runner');

function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-safety-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('verification repairs never discard the original file or prevent startup',t=>{
  const dir=temp(t),file=path.join(dir,'history.json');
  for(const raw of ['[','{}','[null]']) {
    fs.writeFileSync(file,raw);
    const store=require('../verification-runs').createVerificationRuns(file);
    assert.ok(store.warning);
    assert.ok(fs.readdirSync(dir).some(f=>f.includes('.damaged-') && fs.readFileSync(path.join(dir,f),'utf8')===raw));
    assert.ok(store.add({sid:'test',path:'item',status:'pass'}).id);
  }
});
test('stale model or folder settings block new requests but keep receipts readable',async t=>{
  const baseDir=temp(t),calls=[];
  const chats=createStructuredChat({baseDir},{accounts:()=>[{id:'a'}],async run(c,text,a){calls.push(text);a.finishText('ok');}});
  const {id}=chats.create({cwd:baseDir,agent:'local',account:'a'});
  const body={text:'one',action:'send',revision:0,deliveryId:'test-123456789012',settingsRevision:0};
  const send=input=>deliver(chats,{},chats.load(id),input);
  await send(body);await chats.wait(id);
  const config={revision:2,serverId:'default',account:'a',fullFolderAccess:true};
  chats.configure(id,config);
  assert.throws(()=>chats.configure(id,config),/설정이 변경/);
  await send(body);
  for(const action of ['queue','send'])await assert.rejects(send({action,text:'two',revision:2,settingsRevision:0}),{status:409});
  assert.deepEqual(calls,['one']);
});
test('a queued turn does not change the preceding schedule result',async t=>{
  const hub={baseDir:temp(t)};
  let finish;
  const gate=new Promise(r=>finish=r);
  const chats=hub.structuredChat=createStructuredChat(hub,{accounts:()=>[{id:'a'}],
    async run(c,text,a){if(text==='two')await gate;a.finishText(text+' ok');}});
  const {id}=chats.create({cwd:hub.baseDir,agent:'local',account:'a'});
  const result=runScheduledChat(hub,{sessionId:id,runId:'s'},'one',Date.now()+1000,10);
  chats.queue(id,{action:'queue',text:'two'});
  try {assert.equal(await result,'one ok');}finally{finish();await chats.wait(id);}
});
