'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,post,card,wait,h,work,overview})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const {project:p}=await post('',{name:'native counts',agent:'codex',nativeChecks:true,
    cwd:work,termIds:[],tasks:[card('a',{writePaths:[]})]});
  const {id,startedAt}=await post('/start',{projectId:p.id,taskId:'a'});
  await wait(()=>fs.existsSync(work+'/'+id+'.result'));
  const {sid}=JSON.parse(fs.readFileSync(work+'/'+id+'.result'));
  const board=async q=>(await (await h.api('projects'+(q||''))).json()).projects.find(r=>r.id===p.id);
  await wait(async()=> (await board()).sessionIds.includes(sid));
  await overview();
  const root=path.join(dir,'.codex','sessions');
  const log=fs.readdirSync(root,{recursive:true}).find(s=>s.endsWith('-'+sid+'.jsonl'));
  const add=(at,call_id)=>fs.appendFileSync(path.join(root,log),JSON.stringify({type:'response_item',
    timestamp:new Date(at).toISOString(),payload:{type:'function_call',name:'spawn_agent',
      arguments:'{"message":"not-for-board"}',call_id}})+'\n');
  add(startedAt-1,'previous-run');add(Date.now(),'active');
  const res=await h.api('session/subagents?termId='+id+'&expectedStartedAt='+startedAt+'&sessionId='+sid);
  a.equal(res.status,200);a.ok((await res.json()).some(v=>v.id==='active'));
  const full=await board();
  const run=full.sessionRuns.find(r=>r.sessionId===sid);
  a.equal(run.termId,id);a.equal(run.startedAt,startedAt);
  a.ok(run.status&&run.status!=='record');
  a.deepEqual(full.tasks[0].nativeActivity,{observed:1,active:1,done:0,peak:1});
  const slim=await board('?board=.');
  a.equal(slim.summaryOnly,true);
  a.equal(slim.sessionRuns[0].termId,id);
  a.equal(slim.tasks[0].nativeActivity,undefined);
  a.equal(slim.tasks[0].detail,undefined);
  a.ok(!JSON.stringify(full).includes('not-for-board'));
  a.equal((await board()).revision,full.revision);
  console.log('PASS live project session metadata, latest run counts, no prompt and no extra writes');
};
