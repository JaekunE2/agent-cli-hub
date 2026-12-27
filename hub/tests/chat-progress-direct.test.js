'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {createChatProgress}=require('../chat-progress');
const {directProgress}=require('../chat-progress-direct');

test('direct @Codex and @AGY consume assistant events only and never mix concurrent jobs',t=>{
  const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'progress-direct-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir,index:{get:()=>({})}};
  const p=hub.chatProgress=createChatProgress(hub);
  const key={sessionId:'demo'};
  assert.equal(directProgress(hub,{...key,agent:'agy'}),undefined);
  p.view(key,true);
  const a=directProgress(hub,{...key,agent:'agy'});
  const b=directProgress(hub,{...key,agent:'codex'});
  const agy=`[[HUB_PROGRESS|${a.id}|25|AGY]]\n`;
  const codex=`[[HUB_PROGRESS|${b.id}|70|검토]]`;
  const stream=(write,e)=>{for(const c of JSON.stringify(e)+'\n')write(c);};
  for(const type of ['tool','agent_response']) stream(a.agy,{event:'step_update',
    step_update:{step_type:type,text_delta:type==='tool'?agy.replace('25','40'):agy}});
  for(const type of ['command_execution','agent_message']) stream(b.codex,{type:'item.completed',
    item:{type,text:type==='agent_message'?codex:codex.replace('70','30')}});
  stream(b.codex,{type:'item.completed',item:{type:'command_execution',command:'node --test confidential.js',exit_code:0}});
  assert.deepEqual(p.view(key).recent[0].activity.checks,[{failed:false}]);
  assert.deepEqual(p.view(key).recent.map(r=>r.percent),[70,25]);
  stream(a.agy,{event:'result',result:{response:agy+'AGY 응답'}});
  assert.equal(a.finish(''),'AGY 응답');
  assert.equal(b.finish(codex+'\nCodex 응답'),'Codex 응답');
  assert.deepEqual(p.view(key).recent.map(r=>r.history.length),[1,1]);
});
