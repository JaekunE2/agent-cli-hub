'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({load,get,query,done,head,dir,post,git})=>{
  a.equal(done.versions[0].completedCommit,head);
  const list=await load('version-results'+query);
  a.equal(list.results.tasks[0].title,'완료');
  for(const op of ['version-results','version-summary']){
    const path='/api/projects/'+op+query;
    a.equal((await get(path,{},'GET','readonly')).status,403);
    const r=await get(path,{},'GET','full');
    a.equal(r.status,200);
    a.ok(!r.body.toString().includes(dir));
  }
  const tree=git('worktree','list','--porcelain');
  fs.writeFileSync(dir+'/other','after');
  const next=await post({revision:done.revision,snapshotVersion:'1.0.1',sourceVersion:'1.0.0',openWorkspace:true});
  const target=next.versions[1].workspace;
  a.equal(fs.readFileSync(target+'/other','utf8'),'changed\n');
  a.equal(fs.readFileSync(dir+'/other','utf8'),'after');
  a.equal(git('worktree','list','--porcelain'),tree);
  a.equal(git('rev-parse','HEAD'),head);
  console.log('PASS version delta, clean finish guard, results, snapshot listing, commit source without checkout');
};
