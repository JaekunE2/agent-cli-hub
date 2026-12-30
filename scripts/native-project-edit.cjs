'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({h,cwd,key,file,get})=>{
  const post=async(body,status=200,path='',headers={})=>{
    const r=await h.api('projects'+path,{method:'POST',headers:{'x-token':key,
      'content-type':'application/json',...headers},body:JSON.stringify(body)});
    const v=await r.json();
    a.equal(r.status,status,path+' '+(v.error||r.status));
    return v;
  };
  const read=()=>JSON.parse(fs.readFileSync(file));
  const task=(id,extra)=>({id,title:'구현 '+id,stage:'planned',termId:'',after:[],detail:'',...extra});
  const a1=task('a',{writePaths:['src'],checks:['확인'],mergeCommit:'forged',lastRun:{startedAt:999}});
  const a2=task('b',{parentId:'a',writePaths:['src/ui']});
  const agent={agent:'codex',account:'test',model:'example',effort:'high'};
  const draft={cwd,name:'  테스트  ',goal:'제한된 경로',termIds:[],tasks:[a1,a2],...agent,
    execution:{card:agent},autoModel:true,useWiki:true,planFirst:true,maxConcurrent:2};
  await post(draft,403,'',{'x-hub-relay-role':'full'});
  await post({...draft,tasks:[a1,{...a2,writePaths:['other']}]},400);
  await post({...draft,tasks:[{...a1,after:['b']},{...a2,after:['a']}]},400);
  await post({...draft,model:'bad model'},400);
  for(const bad of [{summaryOnly:true},{tasks:[{...a1,termId:7}]},{maxConcurrent:7},
    {tasks:[{...a1,writePaths:['../escape']}]},{linkedProjects:['bad/../id']},
    {tasks:[{...a1,apiExecution:{agent:'local',serverId:'auto',model:'wrong',effort:'auto'}}]}]){
    await post({...draft,...bad},400);
  }
  const git=cwd+'/.git';
  fs.mkdirSync(git+'/refs/heads',{recursive:true});
  fs.mkdirSync(git+'/objects');
  const head='ref: refs/heads/fixture\n';
  fs.writeFileSync(git+'/HEAD',head);
  const {project:p}=await post(draft);
  a.equal(p.worktreeIsolation,false);
  a.ok(p.id&&p.revision===1&&p.name==='테스트');
  a.equal(p.tasks[0].account,agent.account);
  a.equal(p.tasks[0].mergeCommit,'');
  a.equal(read().projects[0].tasks[0].lastRun,undefined);
  a.deepEqual(p.execution,{card:agent});
  const board=async()=>(await get('?board='+p.id)).projects[0];
  a.deepEqual(await board(),p);
  const next=await post({...p,worktreeIsolation:true,decisions:'기준',tasks:[{...p.tasks[0],stage:'doing'},p.tasks[1]]});
  a.equal(next.project.revision,2);
  await post({...p,goal:'stale'},409);
  a.equal((await board()).decisions,'기준');
  a.equal((await board()).worktreeIsolation,true);
  a.equal(read().projects[0].worktreeIsolation,true);
  a.equal(fs.readFileSync(git+'/HEAD','utf8'),head);
  a.deepEqual(fs.readdirSync(git+'/refs/heads'),[]);
  a.ok(!fs.existsSync(git+'/worktrees')&&!fs.existsSync(cwd+'/.hub-worktrees'));
  console.log('PASS project validation, settings, task ownership, stale edits and server-owned fields');
  await require('./native-project-state.cjs')({board,post,read,file});
};
