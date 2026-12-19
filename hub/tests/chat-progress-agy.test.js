'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { SearchIndex } = require('../searchindex');
const { createChatProgress } = require('../chat-progress');

test('AGY · finish 없는 답변과 도구 호출, 다른 요청의 보고를 구분한다', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(),'smart-agy-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const id = require('node:crypto').randomUUID();
  const file = path.join(baseDir,id,'.system_generated','logs','transcript_full.jsonl');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  class Local extends SearchIndex { load() {} }
  const index = new Local(baseDir,null,[]);
  const term = {id:'7',exited:null,meta:{sessionId:id}};
  const p = createChatProgress({baseDir,index,terms:new Map([['7',term]]),agentOf:()=>'agy'});
  index.onChatProgress = p.change;
  const key = {termId:'7'};
  p.view(key,true);
  const row = ()=>p.view(key).recent[0];
  let step_index = 0;
  const write = async (content,extra={})=>{
    const e = {type:'PLANNER_RESPONSE',source:'MODEL',status:'DONE',step_index:step_index++,content,...extra};
    fs.appendFileSync(file,JSON.stringify(e)+'\n');
    await index.updateFile(file);
  };
  const send = async ()=>{
    const req = p.prepare(term,'확인','agy');
    await write('<USER_REQUEST>'+req.text+'</USER_REQUEST>',{type:'USER_INPUT',source:'USER_EXPLICIT'});
    return n=>'[[HUB_PROGRESS|'+req.id+'|'+n+'|검증]]';
  };
  const first = await send();
  await write(first(30),{tool_calls:[{name:'read_file'}]});
  assert.equal(row().percent,30);
  await write(first(100)+'\n답변');
  assert.equal(row().status,'done');
  assert.deepEqual(row().history.map(r=>r.percent),[30,100]);
  const next = await send();
  await write(first(100)+'\n작업 중');
  assert.equal(row().percent,null);
  await write(next(100));
  assert.equal(row().status,'running');
  await write('두 번째 답변');
  assert.equal(row().percent,100);
  const last = await send();
  await write(last(100)+'\n검사 시작',{tool_calls:[{name:'run_command',args:{CommandLine:'npm test'}}]});
  assert.equal(row().status,'running');
  await write('Command exited with code 1.',{type:'GENERIC'});
  await write(last(100)+'\n검사 결과');
  assert.equal(row().reason,'checks');
  assert.equal(row().percent,null);
});
