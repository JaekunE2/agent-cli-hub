'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,post,card,wait,h,work,overview})=>{
  a.match(path.basename(dir),/^native-launch-/);
  a.equal(path.dirname(work),dir);
  const input={name:'guard',agent:'codex',worktreeIsolation:true,cwd:work,termIds:[],
    tasks:[card('source',{writePaths:['src']}),card('read',{writePaths:[]})]};
  const {project:p}=await post('',input);
  const raw=path.join(dir,'data','projects.json');
  const state=JSON.parse(fs.readFileSync(raw,'utf8'));
  const task=state.projects.find(v=>v.id===p.id).tasks[0];
  const run=id=>({projectId:p.id,taskId:id});
  for(const where of [path.join(dir,'other'),path.join(work,'.hub-worktrees','task-source')]){
    fs.mkdirSync(where,{recursive:true});
    task.worktreePath=where;
    fs.writeFileSync(raw,JSON.stringify(state));
    await post('/start',run('source'),409);
    a.equal((await overview()).terms.length,0);
    a.deepEqual(fs.readdirSync(where),[]);
    a.equal(fs.readFileSync(raw,'utf8'),JSON.stringify(state));
  }
  const r=await post('/start',run('read'));
  await wait(()=>fs.existsSync(path.join(work,r.id+'.result')));
  const live=(await (await h.api('projects')).json()).projects[0];
  a.equal(live.tasks[1].startBase.current,true);
  a.equal(live.tasks[0].lastRun,undefined);
  a.equal((await overview()).terms.length,1);
  console.log('PASS unrelated folder and unregistered checkout blocked without writes, read-only in place');
};
