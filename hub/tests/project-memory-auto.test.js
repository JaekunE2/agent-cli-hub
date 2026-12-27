const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {SearchIndex}=require('../searchindex');

for(const agent of ['codex','claude','agy'])test(agent+' completed → same folder recall',async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-mem-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const index=new SearchIndex(cwd,cwd,[]);
  const id='12345678-1234-1234-1234-123456789abc';
  const term={id:'1',cwd,meta:{sessionId:id}};
  const store=require('../project-memory')(path.join(cwd,'vault'));
  a.equal((await store({cwd,action:'auto'})).enabled,false);
  a.equal((await store({cwd,action:'auto',enabled:true})).enabled,true);
  const prepare=require('../project-memory-auto')({index},store);
  const file=path.join(cwd,agent==='agy'?id+'/.system_generated/logs/transcript.jsonl':(agent==='codex'?'rollout-x-':'')+id+'.jsonl');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const jobs=[],result=index.onProjectResult;
  index.onProjectResult=(...args)=>{const r=result(...args);jobs.push(r);return r};
  const request=await prepare(term,agent,'파일 변환 기능 점검');
  const row=(role,text)=>agent==='codex'?{type:'response_item',payload:{type:'message',role,content:[{type:'text',text}],phase:'final_answer'}}:
    agent==='agy'?{type:role==='user'?'USER_INPUT':'PLANNER_RESPONSE',source:role==='user'?'USER':'MODEL',step_index:1,content:text}:
    {type:role,message:{content:[{type:'text',text}],stop_reason:role==='assistant'?'end_turn':null}};
  const write=async rows=>{
    const now=new Date().toISOString();
    fs.appendFileSync(file,rows.map(r=>JSON.stringify({...r,timestamp:now,created_at:now})+'\n').join(''));
    await index.updateFile(file);
    await Promise.all(jobs);
  };
  await write([{type:'event_msg',payload:{type:'task_started',turn_id:'t'}},row('user',request)]);
  a.equal((await store()).notes,0);
  await write([row('assistant','파일 변환 결과를 검증했습니다.\npassword=private-test'),
    {type:'event_msg',payload:{type:'task_complete',turn_id:'t'}},
    {type:'PLANNER_RESPONSE',source:'MODEL',step_index:5,tool_calls:[{name:'finish',args:{}}]},
    {type:'GENERIC',source:'MODEL',step_index:6,status:'DONE'}]);
  await require('./memory-checks.cjs')({store,cwd,term,prepare,index,agent,id});
});
