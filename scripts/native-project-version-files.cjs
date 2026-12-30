'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
module.exports=({saved,p,run,host,get,key})=>{
  const finish=path.join(path.dirname(saved),'finish');
  fs.mkdirSync(finish);
  p.fileRuns[0].finishedAt=3;
  p.tasks[0].lastRun={startedAt:1,fileRunId:run};
  for(const [name,s,t] of [['new.txt',null,'hello'],['old','gone',null],['test','before','after!'],['same','text','text']]){
    if(s!=null)fs.writeFileSync(path.join(saved,name),s);
    if(t!=null)fs.writeFileSync(path.join(finish,name),t);
  }
  return async()=>{
    const args='?projectId='+p.id+'&taskId=task&run='+run;
    const load=async op=>(await host.api('projects/'+op)).json();
    const row=await load('task-result'+args+'&changes=1');
    a.equal(row.source,'snapshot');
    a.equal(row.snapshotId,run);
    a.equal(row.total,3);
    a.deepEqual(row.files,[{path:'new.txt',status:'A'},{path:'old',status:'D'},{path:'test',status:'M'}]);
    const file='task-result-file'+args+'&path=new.txt';
    const meta=await load(file);
    a.equal(meta.kind,'text');
    a.equal(meta.name,'new.txt');
    const raw=await host.api('projects/'+file+'&raw=1',{headers:{'x-token':key,range:'bytes=1-3'}});
    a.equal(raw.status,206);
    a.equal(await raw.text(),'ell');
    for(const input of [file.replace('taskId=task','taskId=other'),file.replace('new.txt','..%2Fstart%2Fold')]){
      const r=await host.api('projects/'+input);
      a.ok([400,403,404].includes(r.status));
    }
    a.equal((await get('/api/projects/'+file,{},'GET','full')).status,403);
    console.log('PASS scoped result diff, equal-size content, byte ranges, traversal and relay boundaries');
  };
};
