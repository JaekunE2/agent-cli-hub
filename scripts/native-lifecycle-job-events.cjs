'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const c=randomUUID(),d=randomUUID(),child=randomUUID();
const code=dir=>dir+'/.codex/sessions/rollout-'+c+'.jsonl';
const claude=dir=>dir+'/.claude/projects/test/'+d+'.jsonl';
const add=(file,row)=>fs.appendFileSync(file,JSON.stringify({...row,timestamp:new Date().toISOString()})+'\n');
exports.seed=(dir,work)=>{
  fs.mkdirSync(dir+'/.claude/projects/test',{recursive:true});
  add(code(dir),{type:'session_meta',payload:{id:c,cwd:work,source:'cli'}});
  add(claude(dir),{type:'user',cwd:work,message:{role:'user',content:'test'}});
};
exports.check=async(dir,api)=>{
  const list=id=>api('session/subagents?sessionId='+id);
  const one=async()=>(await list(c))[0];
  const call=(id,name,args,out)=>{
    const response=payload=>add(code(dir),{type:'response_item',payload});
    response({type:'function_call',name,arguments:JSON.stringify(args),call_id:id});
    response({type:'function_call_output',call_id:id,output:JSON.stringify(out)});
  };
  call('task1','spawn_agent',{message:'hello'},{agent_id:child});
  a.equal((await one()).status,'running');
  call('wait1','wait_agent',{ids:[child]},{status:{[child]:{completed:'done'}}});
  a.equal((await one()).status,'done');
  call('send1','send_input',{id:child},{submission_id:'test'});
  a.equal((await one()).status,'running');
  call('close1','close_agent',{id:child},{previous_status:'running'});
  a.equal((await one()).status,'stopped');
  call('wait2','wait_agent',{ids:[child]},{status:{[child]:'completed'}});
  a.equal((await one()).status,'stopped');
  const msg=(role,content,meta={})=>add(claude(dir),{type:role,message:{role,content},...meta});
  msg('assistant',[{type:'tool_use',id:'agent1',name:'Agent',input:{prompt:'job'}}]);
  msg('user',[{type:'tool_result',tool_use_id:'agent1'}],{toolUseResult:{agentId:'worker1',status:'async_launched'}});
  a.equal((await list(d))[0].status,'running');
  msg('user','<task-id>worker1</task-id><status>completed</status><summary>completed worker</summary>');
  a.equal((await list(d))[0].status,'done');
  await require('./native-lifecycle-job-details.cjs')({dir,d,api,msg});
  console.log('PASS Codex wait, resume and close, stale output and Claude task completion');
};
