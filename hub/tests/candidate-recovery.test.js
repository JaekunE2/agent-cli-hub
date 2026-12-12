'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {candidateBaseline,candidateWorktree}=require('../project-candidate-git');

test('restart continues matching candidate evidence only, never resubmits or applies',async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-restore-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
  const {hub,cwd,git}=require('./candidate-fixture')(root);
  const scope={term:1,startedAt:10};
  const {project,task}=await require('../candidate-chat').chatScope(hub,scope);
  const base=await candidateBaseline(cwd);
  const testFile=await require('../project-verification').testFile(cwd,'page.test.cjs');
  const run={id:randomUUID(),base,state:'running',chatScope:scope,project:project.id,task:task.id,
    version:'',cwd,startedAt:new Date().toISOString(),path:testFile.relative,digest:testFile.digest,behavior:'button',candidates:[]};
  for(const i of [1,2]) {
    const tree=await candidateWorktree(base.root,path.join(base.root,'.hub-worktrees','compare-'+run.id+'-'+i),base.commit);
    const dir=path.join(tree,'web');
    fs.writeFileSync(path.join(dir,'index.html'),'<button>new</button>');
    const id=randomUUID();
    run.candidates.push({id,dir,state:'running'});
    hub.terms.set(String(i+1),{id:i+1,cwd:dir,exited:null,meta:{scheduleRun:{id,deadline:Date.now()+30000}},
      msgs:[{role:'user',text:'work\n[스케줄 실행 ID: '+id+']'},{role:'assistant',text:'done'},
        ...(i===2?[{role:'user',text:'new instruction'}]:[])]});
  }
  hub.termDocOf=t=>({msgs:t.msgs});
  require('../vault-formats').writeJsonAtomic(path.join(root,'data','project-candidates',project.id+'--compare.json'),run);
  const runner=require('../schedule-term-runner').createScheduleTermRunner({hub});
  let starts=0;
  runner.start=()=>{starts++;};
  const service=require('../project-candidates').createProjectCandidates(hub,runner);
  await service.resume();
  await service.resume();
  for(let i=0;i<150 && service.view(project,task).run.state==='running';i++)await delay(50);
  const result=service.view(project,task).run;
  assert.equal(result.state,'done');
  assert.equal(starts,0);
  assert.equal(result.candidates[0].check,'pass',result.candidates[0].error);
  assert.equal(result.candidates[1].state,'failed');
  assert.equal(git('rev-parse','HEAD'),base.commit);
});
