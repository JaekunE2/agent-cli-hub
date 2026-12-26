'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { SearchIndex } = require('../searchindex');
const { createChatProgress } = require('../chat-progress');

for(const agent of ['claude','codex','agy']) test(`${agent} · 색인에 원문과 답변만 남기고 도구·중복 보고를 무시`,async t=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'progress-index-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const id = '12345678-1234-1234-1234-123456789abc';
  const file = path.join(dir,agent==='agy'?id+'/.system_generated/logs/transcript.jsonl':(agent==='codex'?'rollout-x-':'')+id+'.jsonl');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const index = new SearchIndex(dir,dir,[]);
  const term = {id:'77',startedAt:100,meta:{sessionId:id}};
  const p=createChatProgress({baseDir:dir,index,agentOf:()=>agent,terms:new Map([['77',term]])});
  index.onChatProgress=p.change;
  const key={termId:'77'};
  p.view(key,true);
  const req=p.prepare(term,'내용',''+agent);
  const s=n=>`[[HUB_PROGRESS|${req.id}|${n}|점검]]`;
  const row=(role,text,last)=>agent==='codex' ? {type:'response_item',payload:{type:'message',role,content:[{type:'text',text}],phase:last?'final_answer':'commentary'}}
    :agent==='agy'?{type:role==='user'?'USER_INPUT':'PLANNER_RESPONSE',step_index:1,source:role==='user'?'USER':'MODEL',content:text}
    :{type:role,message:{content:[{type:'text',text}],stop_reason:last?'end_turn':null}};
  const write=async rows=>{
    fs.appendFileSync(file,rows.map(r=>JSON.stringify(r)+'\n').join(''));
    await index.updateFile(file);
  };
  await write([...(agent==='codex'?[{type:'event_msg',payload:{type:'task_started',turn_id:'turn'}}]:[]),row('user',req.text),
    row('assistant',s(35)),row('assistant',s(35)),row('assistant',s(100))]);
  assert.equal(p.view(key).recent[0].percent,35);
  if (agent==='codex') {
    const usage={input_tokens:120,cached_input_tokens:20,output_tokens:10,total_tokens:130};
    const sample={type:'event_msg',payload:{type:'token_count',info:{total_token_usage:usage}}};
    await write([{type:'turn_context',payload:{turn_id:'turn',model:'gpt-6.1-sol'}},sample,sample,
      {type:'response_item',payload:{type:'function_call',name:'update_plan',arguments:JSON.stringify({plan:[{status:'completed'}]})}},
      {type:'event_msg',payload:{type:'token_count',info:{last_token_usage:{total_tokens:300},model_context_window:1000}}}]);
    assert.deepEqual(p.view(key).recent[0].usage,{tokens:130,usd:302/1e6});
  } else {
    const sample=row('assistant','');
    const usage={input_tokens:100,output_tokens:20};
    if(agent==='agy')Object.assign(sample,{step_index:2,...usage});
    else Object.assign(sample.message,{id:'repeat',usage});
    await write([sample,sample]);
    const observed=p.view(key).recent[0].usage;
    assert.equal(observed.tokens,120);
    assert.ok(observed.usd>0);
  }
  const expected=agent==='codex'?['내용','⚙ update_plan']:['내용'];
  assert.deepEqual(index.get(id).msgs.map(m=>m.text),expected);
  await write([{type:'user',message:{content:[{type:'tool_result',tool_use_id:'id',content:s(55)}]}},
    row('assistant','결과',true),
    {type:'event_msg',payload:{type:'task_complete',turn_id:'turn'}},
    {type:'PLANNER_RESPONSE',source:'MODEL',step_index:5,tool_calls:[{name:'finish',args:{}}]},
    {type:'GENERIC',step_index:6,status:'DONE',source:'MODEL'}]);
  assert.deepEqual(index.get(id).msgs.map(m=>m.text),[...expected,'결과']);
  assert.equal(index.get(id).firstPrompt,'내용');
  assert.deepEqual(p.view(key).recent[0].history.map(r=>r.percent),[35,100]);
  if(agent==='codex') assert.deepEqual(p.view(key).recent[0].activity,{contextPct:30,plan:{done:1,total:1}});
  const example='후속 예시 [Hub SMART '+req.id+']';
  const next=p.prepare(term,example,agent);
  if (agent==='agy') assert.ok(next.text.includes('[[HUB_PROGRESS|'+next.id+'|N|status]]'));
  else assert.equal(next.text,example+' [Hub SMART '+next.id+']');
  const reset={
    claude:{type:'system',subtype:'compact_boundary'},
    agy:{type:'USER_INPUT',content:'<USER_SETTINGS_CHANGE>model changed</USER_SETTINGS_CHANGE>'},
    codex:{type:'event_msg',payload:{type:'context_compacted'}},
  };
  await write([row('user',next.text),row('assistant',s(75).replace(req.id,next.id)),reset[agent]]);
  assert.equal(p.view(key).recent[0].percent,75);
  assert.equal(index.get(id).msgs.filter(m=>m.role==='user').at(-1).text,example);
  assert.match(p.prepare(term,'재개',agent).text,/For this and later requests/);
});
