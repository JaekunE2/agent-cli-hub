'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,sid,id,startedAt,h})=>{
  const hooks=path.join(dir,'data/hooks');
  fs.mkdirSync(hooks,{recursive:true});
  fs.mkdirSync(path.join(work,'.git'),{recursive:true});
  fs.writeFileSync(path.join(work,'AGENTS.md'),'do not show file text');
  fs.writeFileSync(path.join(dir,'AGENTS.md'),'outside workspace');
  const events=[['Read','src/a.rs'],['Edit','src/a.rs'],['Agent','research'],['Agent','research']];
  const rows=events.map(([tool,target],i)=>JSON.stringify({tool,target,sessionId:sid,status:'done',ts:startedAt+i,
    ...(tool==='Agent'&&{subagentId:'child'})}));
  fs.writeFileSync(path.join(hooks,'sid-'+sid+'.jsonl'),rows.join('\n')+'\n');
  const route='session/traces?termId='+id+'&sessionId='+sid+'&cwd='+encodeURIComponent(dir);
  const res=await h.api(route+'&expectedStartedAt='+startedAt);
  a.equal(res.status,200);
  const trace=await res.json();
  a.equal(trace.cwd,work);
  a.equal(trace.hookCount,4);
  a.equal(trace.visitedFiles[0].reads,1);
  a.equal(trace.visitedFiles[0].edits,1);
  a.equal(trace.subagents.length,1);
  a.equal(trace.instructions.length,1);a.equal(trace.instructions[0].scope,'workspace');
  a.doesNotMatch(JSON.stringify(trace),/outside workspace|do not show/);
  a.equal((await h.api(route+'&expectedStartedAt=1')).status,409);
};
