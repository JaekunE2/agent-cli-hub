'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({cwd,get},{id,dir,head},local)=>{
  const prefix=cwd+'/data/';
  const sample={commit:head,cwd:dir,state:'watching',handled:['fixture']};
  const seed=(name,fields)=>{
    const file=prefix+name+'-watch.json';
    fs.writeFileSync(file,JSON.stringify([{...sample,...fields}]),{flag:'wx'});
    return ()=>JSON.parse(fs.readFileSync(file));
  };
  const check=seed('project-ci',{id,taskId:'task'});
  const session=seed('session-ci',{key:dir.toLowerCase(),termId:'55'});
  const notes=seed('review',{id,key:JSON.stringify([id,'task']),task:'task'});
  const q='?id='+id+'&task=task';
  for(const [name,op,read] of [
    ['projects/ci'+q,'projects/ci'+q,check],
    ['git/ci?id='+id,'git/ci/watch',session]
  ]){
    const row=await local(name);
    a.equal(row.watch.state,'watching');
    const remote=JSON.parse((await get('/api/'+name,{},'GET','full')).body);
    a.equal(remote.canWatch,false);
    a.equal((await get('/api/'+op,{id,enabled:false},'POST','full')).status,403);
    await local(op,{id,commit:head,enabled:true},409);
    a.equal(read()[0].state,'watching');
    const resp=await local(op,{id,commit:head,enabled:false});
    a.equal(resp.watch.state,'cancelled');
    a.deepEqual(read()[0].handled,['fixture']);
    a.equal(read()[0].state,'cancelled');
  }
  a.equal((await local('projects/review'+q,{action:'unwatch'})).stopped,true);
  a.deepEqual(notes(),[]);
  console.log('PASS legacy CI and review watches, relay write denial, local unsubscribe without remote');
};
