'use strict';
const a=require('node:assert/strict'),path=require('node:path');
module.exports=async({host,get,key,cwd},{id,dir,head,git})=>{
  a.equal(git('remote'),'');
  const local=async(op,body,status=200)=>{
    const r=await host.api(op,body?{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(body)}:undefined);
    const v=await r.json();a.equal(r.status,status,op+' '+v.error);return v;
  };
  const query='?id='+id;
  const draft=await local('git/pr/draft'+query);
  a.equal(path.resolve(draft.root),dir);
  a.equal(draft.title,'다음');
  a.match(draft.body,/변경 요약/);
  a.equal(draft.commitCount,1);
  a.ok(draft.dirtyCount>0);
  for(const op of ['git/ci'+query,'projects/ci'+query+'&task=task']){
    const view=await local(op);
    a.equal(view.state,'unavailable');
    a.deepEqual(view.checks,[]);
    const r=await get('/api/'+op,{},'GET','full');
    a.equal(r.status,200,op);
    a.equal(JSON.parse(r.body).state,'unavailable');
    a.ok(!r.body.toString().includes(dir));
    a.equal((await get('/api/'+op,{},'GET','readonly')).status,403);
  }
  await require('./native-project-watch.cjs')({cwd,get},{id,dir,head},local);
  await local('projects/ci'+query+'&task=absent',null,409);
  await local('projects/review'+query,{action:'inspect'},409);
  await local('git/pr/create',{id,title:'blocked',body:'',base:'main'},409);
  a.equal((await get('/api/git/pr/draft'+query,{},'GET','full')).status,403);
  a.equal(git('remote'),'');
  a.equal(git('rev-parse','HEAD'),head);
  console.log('PASS forge scoped local draft, offline CI, rejected writes, full vs readonly relay');
};
