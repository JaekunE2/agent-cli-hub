'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
exports.seed=(db,id,child)=>{
  for(const name of ['parent_conversation_id TEXT','agent_name TEXT','status TEXT','not_fully_idle INTEGER',
    'killed INTEGER','last_modified_time TEXT'])db.exec('ALTER TABLE conversation_summaries ADD COLUMN '+name);
  db.prepare("UPDATE conversation_summaries SET parent_conversation_id=?,status='AGENT_RUNNING',not_fully_idle=1,last_modified_time=? WHERE conversation_id=?")
    .run(id,new Date().toISOString(),child);
};
exports.check=async(dir,id,child,root,api)=>{
  const file=root(dir)+'/brain/'+id+'/.system_generated/logs/transcript_full.jsonl';
  const append=(type,content,fields={})=>fs.appendFileSync(file,
    JSON.stringify({type,content,timestamp:new Date().toISOString(),...fields})+'\n');
  const read=()=>api('session/subagents?sessionId='+id);
  const start=(sid,n)=>append('GENERIC','Tool is running as a background task with task id: '+sid+'/task-'+n+
    '\nTask Description: demo-'+n,{status:'RUNNING',step_index:n});
  for(const n of [10,12]){
    append('PLANNER_RESPONSE','',{step_index:n-1,tool_calls:[
      {name:'run_command',args:{CommandLine:'demo-'+n,IsDaemon:n===10,toolSummary:'demo task'}}]});
    start(id,n);
  }
  start(randomUUID(),19);
  const jobs=await read();
  a.equal(jobs.length,3);
  a.equal(jobs.find(j=>j.targetSessionId===child).status,'running');
  a.equal(jobs.find(j=>j.id==='agy-task:task-10').daemon,true);
  a.equal(jobs.find(j=>j.id==='agy-task:task-12').daemon,false);
  append('SYSTEM_MESSAGE','[Message] sender='+id+'/task-12 priority=high content=Task id "'+id+
    '/task-12" finished with result:\nCommand exited with code 0.\nexample result');
  const item=await api('session/subagent-detail?sessionId='+id+'&id=agy-task:task-12');
  a.equal(item.status,'done');
  a.match(item.lastMessage,/example result/);
  append('SYSTEM_MESSAGE','[Message] sender=system priority=high content=All your subagents and background tasks have been stopped due to server restart');
  a.equal((await read()).find(j=>j.id==='agy-task:task-10').status,'stopped');
  console.log('PASS AGY child ownership, foreign task refusal, daemon, finish details and restart');
};
