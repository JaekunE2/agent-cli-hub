'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./terminal-phase-fixture.cjs')('agy',async({dir,meta,open,show,server})=>{
  const sessionId=require('node:crypto').randomUUID();
  const log=path.join(dir,'.gemini','antigravity','brain',sessionId,'.system_generated','logs','transcript.jsonl');
  fs.mkdirSync(path.dirname(log),{recursive:true});
  const emit=(user,text,tool=false)=>fs.appendFileSync(log,JSON.stringify({
    type:user?'USER_INPUT':'PLANNER_RESPONSE',created_at:new Date().toISOString(),status:'DONE',
    content:user?'<USER_REQUEST>'+text+'</USER_REQUEST>':text,tool_calls:tool?[{name:'read_file'}]:[]
  })+'\n');
  emit(true,'검증 준비');
  await meta({sessionId});
  const pages=[];
  for(const width of [390,1280]){
    const p=await open(width,p=>p.addInitScript(()=>localStorage.setItem('ach-session-filter','live')));
    await show(p,'chat');
    await p.waitForFunction(()=>state.chatEventsOnline?.());
    if(!pages.length)await p.locator('.smart-switch:visible').press('Space');
    await p.locator('.smart-switch:enabled[aria-checked=true]').waitFor();
    pages.push(p);
  }
  for(let i=0;i<2;i++){
    const id=require('node:crypto').randomBytes(12).toString('hex');
    emit(true,'검증 [Hub SMART '+id+']');
    for(const n of [30,75,100]){
      emit(false,'[[HUB_PROGRESS|'+id+'|'+n+'|검증]]'+(n===100?'\n완료':''),n<100);
      const current=(await (await server.api('chat-progress?sessionId='+sessionId)).json()).recent[0];
      a.equal(current.requestId,id);
      a.equal(current.percent,n);
      for(const p of pages)await p.locator('.smart-meter[aria-valuenow="'+n+'"]').waitFor({timeout:6000});
    }
    for(const p of pages)await p.locator('.chat-progress-host[data-status=done]').waitFor();
  }
  console.log('PASS AGY terminal SMART · 30 → 75 → 100 twice · 390 and 1280');
}).catch(e=>{console.error(e);process.exitCode=1});
