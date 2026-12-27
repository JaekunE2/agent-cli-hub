'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createGeminiChat}=require('../gemini-chat');
function setup(t){
 const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'gemini-list-'));
 t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
 const input={cwd:baseDir,account:'fixture'},calls=[];
 const hub={baseDir,geminiAccounts:()=>[{id:'fixture',apiKey:()=>true}]};
 const chats=createGeminiChat(hub,async ({contents})=>{
   calls.push(contents.length);return {role:'model',parts:[{text:'ok'}]};
 });
 return {chats,input,calls,hub};
}
test('a completed Gemini reply updates the warm list without reopening unrelated sessions',async t=>{
 const {chats,input}=setup(t);
 for(let i=0;i<30;i++)chats.create(input);
 const {id}=chats.create(input);
 const chat=chats.load(id);
 assert.equal(chats.list().length,31);
 const read=fs.readFileSync;
 let reads=0;
 t.mock.method(fs,'readFileSync',(file,...args)=>{
   if(String(file).endsWith('.json') && path.basename(file)!==id+'.json')reads++;
   return read(file,...args);
 });
 await chats.send(chat,{revision:0,text:'hello'});
 const next=chats.create(input);
 assert.equal(chats.list().length,32);
 assert.equal(chats.completedChats(0)[0].title,'hello');
 assert.ok(chats.list().some(row=>row.id===next.id));
 assert.equal(reads,0);
});
test('a stale Gemini snapshot cannot replace newer messages',async t=>{
 const {chats,input,calls}=setup(t);
 const {id}=chats.create(input);
 const stale=chats.load(id);
 await chats.send(chats.load(id),{revision:0,text:'first'});
 await assert.rejects(chats.send(stale,{revision:0,text:'stale'}),/갱신/);
 assert.deepEqual(calls,[1]);
 assert.equal(chats.view(chats.load(id)).messages[0].text,'first');
});
test('another writer finishing during generation keeps the accepted conversation',async t=>{
 const {chats,input,hub}=setup(t);
 const {id}=chats.create(input);
 const other=createGeminiChat(hub,async()=>{
   await chats.send(chats.load(id),{text:'newer',revision:0});
   return {role:'model',parts:[{text:'late answer'}]};
 });
 const before=other.load(id);
 await assert.rejects(other.send(before,{text:'stale',revision:0}),/갱신/);
 assert.equal(before.contents.length,0);
 assert.deepEqual(chats.view(other.load(id)).messages.map(m=>m.text),['newer','ok']);
});
