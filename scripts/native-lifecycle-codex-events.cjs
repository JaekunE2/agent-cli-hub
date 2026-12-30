'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const sid=randomUUID(),turn=randomUUID(),now=Date.now()-10000,reset=Math.floor(now/1000)+4200;
const file=dir=>dir+'/.codex/sessions/rollout-'+sid+'.jsonl';
let idx=0;
const line=(type,payload)=>JSON.stringify({type,payload,timestamp:new Date(now+(++idx)*100).toISOString()})+'\n';
const counts=(n,wide,tid=turn)=>line('event_msg',{type:'token_count',turn_id:tid,info:{total_token_usage:{
  input_tokens:n,cached_input_tokens:n/10,output_tokens:n/5,reasoning_output_tokens:n/10,total_tokens:n+n/5}},
  rate_limits:{limit_id:'codex',secondary:{resets_at:reset,window_minutes:10080,used_percent:5}},
  extra:wide?'x'.repeat(1800):''});
exports.seed=({dir,work})=>fs.writeFileSync(file(dir),line('session_meta',{id:sid,cwd:work,source:'cli'})+
  line('response_item',{type:'message',role:'user',content:'demo'})+
  line('event_msg',{type:'task_started',turn_id:turn})+
  line('turn_context',{turn_id:turn,model:'gpt-6.1-terra',effort:'medium'})+
  counts(100,false)+counts(200,true));
exports.check=async({dir,h})=>{
  const read=async route=>{const r=await h.api(route);a.equal(r.status,200);return r.json()};
  const show=()=>read('transcript?id='+sid);
  const totals=async()=> (await read('codex/tokens?week')).groups.filter(t=>t.model==='gpt-6.1-terra');
  await show();
  a.deepEqual(await totals(),[]);
  const done=line('event_msg',{type:'turn_aborted',turn_id:turn});
  fs.appendFileSync(file(dir),done.trimEnd());
  await show();a.deepEqual(await totals(),[]);
  fs.appendFileSync(file(dir),'\n');await show();
  const [row]=await totals();
  a.equal(row.effort,'medium');a.equal(row.events,2);a.equal(row.uncached_input_tokens,180);
  a.equal(row.output_tokens,40);a.equal(row.total_tokens,240);
  fs.appendFileSync(file(dir),done);
  await show();a.deepEqual(await totals(),[row]);
  await require('./native-lifecycle-codex-turn.cjs')({file:file(dir),counts,line,show,turn});
  console.log('PASS native Codex incremental usage, partial, stopped turn, wide row and replay');
};
