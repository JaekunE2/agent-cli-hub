'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(t,run){
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-prompts-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const c=require('../structured-chat').createStructuredChat({baseDir},{accounts:()=>[{id:'x'}],run});
  const {id}=c.create({agent:'codex',account:'x',cwd:baseDir});
  const get=()=>c.load(id);
  const send=async text=>{
    c.send(get(),{text,revision:get().messages.length});
    await c.wait(id);
  };
  return {c,get,send,id};
}
const ask=control=>control.questions({id:'msg',questions:[{title:'Choose one'},{title:'Next'}]});

test('ordinary chat clears old choices only after accepting a new prompt',async t=>{
  const {get,send,c}=fixture(t,async(_,text,control)=>{if(text==='ask')ask(control)});
  await send('ask');
  assert.equal(get().pendingQuestions.length,2);
  assert.throws(()=>c.send(get(),{text:'bad',revision:0}));
  assert.equal(get().pendingQuestions.length,2);
  await send('new topic');
  assert.equal(c.view(get()).prompt,undefined);
  await send('ask');
  assert.throws(()=>c.dismissQuestions(get(),'wrong'));
  c.dismissQuestions(get(),get().pendingQuestions[0].id);
  assert.equal(c.view(get()).prompt,undefined);
  assert.equal(get().messages.length,3);
});

test('stop clears pending choices and accepts retry on interrupt failure',async t=>{
  let attempts=0;
  const {get,send,c}=fixture(t,(_,text,control)=>new Promise(resolve=>{
    ask(control);
    control.onStop(()=>{if(++attempts===1)throw Error();resolve('stopped')});
  }));
  const finish=send('test');
  await tick();
  c.stop(get());
  await tick();
  assert.equal(get().status,'working');
  assert.match(get().error,/다시 중단/);
  c.stop(get());
  await finish;
  assert.equal(get().status,'stopped');
  assert.equal(c.view(get()).prompt,undefined);
});

test('stop can cancel Codex initialization before turn start',async()=>{
  let abort,closed=false;
  const task=require('../structured-codex').runCodex({}, {}, 'test',{
    onStop:fn=>{abort=fn},stopped:()=>true
  },()=>({request:()=>new Promise(()=>{}),close(){closed=true}}));
  abort();
  assert.equal(await task,'stopped');
  assert.ok(closed);
});
