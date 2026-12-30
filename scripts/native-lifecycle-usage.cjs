'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const [id,cid,aid]=[randomUUID(),randomUUID(),randomUUID()];
const time=sec=>new Date(1700000000000+sec*1000).toISOString();
const line=(type,payload,n)=>({type,payload,timestamp:time(n)});
const goal=(text,n)=>line('response_item',{type:'message',role:'user',
  content:'<codex_internal_context source="user_goal">\n'+text+'\n</codex_internal_context>'},n);
const codex=dir=>path.join(dir,'.codex/sessions/rollout-'+id+'.jsonl');
const store=(file,rows)=>{
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
};
exports.seed=({dir,work,key})=>{
  require('./native-lifecycle-usage-goal.cjs').seed(dir);
  require('./native-lifecycle-codex-events.cjs').seed({dir,work});
  require('./native-lifecycle-codex-watch.cjs').seed({dir,work});
  const info={total_token_usage:{input_tokens:100,cached_input_tokens:20,output_tokens:60,
    reasoning_output_tokens:50,total_tokens:210},last_usage_includes_reasoning:false};
  store(codex(dir),[
    line('session_meta',{id,cwd:work},1),line('response_item',{type:'message',role:'user',content:'usage'},2),
    goal('User set the goal: '+JSON.stringify('목표 '+key+' C:\\Users\\fixture\\work'),3),
    line('event_msg',{type:'token_count',info,padding:'x'.repeat(1800)},4),
    line('event_msg',{type:'token_count',info:{total_token_usage:{input_tokens:8}}},5)
  ]);
  store(path.join(dir,'.claude/projects/demo',cid+'.jsonl'),[5,12,10].map(output_tokens=>({
    type:'assistant',message:{id:'m1',usage:{input_tokens:50,output_tokens,cache_read_input_tokens:3,
      cache_creation_input_tokens:2},content:'ok'}})));
  store(path.join(dir,'.gemini/antigravity/brain',aid,'.system_generated/logs/transcript_full.jsonl'),
    [1,2].map(output_tokens=>({type:'PLANNER_RESPONSE',step_index:0,input_tokens:100,output_tokens,
      cache_read_tokens:3,cache_write_tokens:4,content:'out'})));
  const project={id:'p1',name:'Check',cwd:work,tasks:[{id:'a',title:'parent',stage:'doing'},
    {id:'b',title:'child',parentId:'a',stage:'doing'}]};
  const data=require('../hub/import-portable').projects([project]);
  data.hidden=['hidden'];
  data.links.p1={ids:[id,cid,aid,'hidden'],tasks:{[id]:'a',[cid]:'b',[aid]:'b'},
    roles:{[id]:'review',[aid]:work},tokenLedger:{
    hidden:{input:999,agent:'codex',taskId:'a'},
    [id]:{agent:'codex',taskId:'a',input:95,total:95,kept:true}
  }};
  fs.writeFileSync(path.join(dir,'data/projects.json'),JSON.stringify(data));
};
exports.check=async args=>{
  await require('./native-lifecycle-codex-watch.cjs').start(args);
  await require('./native-lifecycle-usage-cases.cjs')({...args,id,cid,aid,goal,codex,line});
  await require('./native-lifecycle-usage-goal.cjs').run({...args,goal,line});
  await require('./native-lifecycle-codex-tokens.cjs')(args);
  await require('./native-lifecycle-codex-reset.cjs')(args);
  await require('./native-lifecycle-codex-events.cjs').check(args);
  await require('./native-lifecycle-codex-watch.cjs').check(args);
};
