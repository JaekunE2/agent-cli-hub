'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async fixture=>{
  if(process.argv.includes('--floorplan-only'))return require('./native-project-floorplan.cjs')(fixture);
  if(process.argv.includes('--subchat-only'))return require('./native-project-workspace.cjs')(fixture);
  if(process.argv.includes('--attention-only'))return require('./native-project-attention.cjs')(fixture);
  if(process.argv.includes('--candidates-only'))return require('./native-project-candidates.cjs')(fixture);
  if(process.argv.includes('--refs-only'))return require('./native-project-refs.cjs')(fixture);
  const {cwd,host,key,get}=fixture;
  const {id,dir,file,head,first,git,write}=await require('./native-git-sample.cjs')(fixture);
  a.equal(path.dirname(fs.realpathSync.native(dir)),cwd);
  const ref=git('symbolic-ref','HEAD');
  const data=cwd+'/data/projects.json',raw=JSON.parse(fs.readFileSync(data));
  const p=raw.projects.find(v=>v.id===id);
  const commit=git('commit-tree',git('rev-parse',first+'^{tree}'),'-p',head,'-m','reviewed');
  const t={id:'a',title:'확인',stage:'merge',reviewStatus:'merge-blocked',reviewPaused:true,after:[],
    writePaths:['other'],mergeCommit:commit,startBase:{commit:head,ref}};
  const save=(tasks=[t])=>{p.tasks=tasks;p.revision++;fs.writeFileSync(data,JSON.stringify(raw))};
  const req={projectId:id,taskId:t.id,force:true,async:true,retryMerge:true};
  const route='projects/autopilot/complete';
  const post=async(extra={},status=200)=>{
    const r=await host.api(route,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({...req,...extra})});
    const v=await r.json();a.equal(r.status,status,v.error);return v;
  };
  const remote=extra=>get('/api/'+route,{},'POST','full',Buffer.from(JSON.stringify({...req,...extra})).toString('base64'));
  save();
  const before=git('status','--porcelain=v1','-z');
  a.equal((await post()).preview.ready,false);
  a.equal(git('status','--porcelain=v1','-z'),before);
  write(file,'old\n');git('add','--',file);
  for(const name of ['new.txt','binary.bin','.env'])fs.unlinkSync(path.join(dir,name));
  a.equal(git('status','--porcelain'),'');
  if(process.argv.includes('--integration-tests')){
    return require('./native-project-integration.cjs')({git,dir,cwd,data,p,t,save,post,write,ref,host,key});
  }
  write('other','metadata\n');git('add','--','other');
  t.startBase.commit=first;
  t.mergeCommit=git('commit-tree',git('write-tree'),'-p',first,'-m','conflicting');
  write('other','changed\n');git('add','--','other');save();
  const divergent=(await post()).preview;
  a.equal(divergent.ready,false);
  a.equal(divergent.conflicts,1);
  a.equal(git('rev-parse','HEAD'),head);
  a.equal(git('status','--porcelain'),'');
  if(process.argv.includes('--clean-only')){
    return require('./native-project-merge-clean.cjs')({git,dir,file,p,t,save,post,write,head,ref,first,data});
  }
  if(process.argv.includes('--resolve-only')){
    const fixture={git,dir,cwd,p,t,save,post,remote,write,head,ref};
    await require('./native-project-merge-resolution.cjs')(fixture);
    const card=JSON.parse(fs.readFileSync(data)).projects.find(v=>v.id===id).tasks[0];
    a.equal(card.stage,'done');a.equal(card.mergeTip,git('rev-parse','HEAD'));return;
  }
  t.startBase.commit=head;t.mergeCommit=commit;
  if(process.argv.includes('--batch-only')){
    const fixture={t,p,save,post,remote,git,dir,write,head,ref};
    await require('./native-project-merge-batch.cjs')(fixture);
    const tasks=JSON.parse(fs.readFileSync(data)).projects.find(v=>v.id===id).tasks;
    a.equal(tasks.length,3);
    a.ok(tasks.every(t=>t.testTimes.integrationDiff.ok&&t.testTimes.integrationDiff.startedAt===tasks[0].testTimes.integrationDiff.startedAt));
    a.ok(tasks.every(t=>t.stage==='done'&&t.mergeTip===git('rev-parse','HEAD')));
    return;
  }
  await require('./native-project-merge-apply.cjs')({t,save,post,remote,git,head,commit,ref,data});
};
