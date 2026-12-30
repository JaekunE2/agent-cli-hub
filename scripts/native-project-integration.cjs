'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({git,dir,cwd,data,p,t,save,post,write,ref,host,key})=>{
  const file='behavior.test.cjs';
  write(file,"require('node:test')('check',()=>require('node:assert')(require('node:fs').readFileSync('other','utf8').trim()!=='fail'));\n");
  git('add','--',file);
  git('commit','-qm','approved behavior fixture');
  const base=git('rev-parse','HEAD');
  const tip=value=>{
    write('other',value+'\n');git('add','--','other');
    const id=git('commit-tree',git('write-tree'),'-p',base,'-m','proposal');
    write('other','changed\n');git('add','--','other');
    return id;
  };
  const bad=tip('fail'),good=tip('ok');
  t.startBase={commit:base,ref};
  t.mergeCommit=bad;
  save();
  const st=fs.statSync(dir,{bigint:true});
  const binding={path:dir,source:dir,key:process.platform==='win32'?dir.toLowerCase():dir,identity:st.dev+':'+st.ino};
  fs.writeFileSync(path.join(cwd,'data/workspace-contexts.json'),JSON.stringify({schemaVersion:1,
    trustedFolders:[{id:'trusted',binding}],sessionFolders:{},trustRevision:1}),{flag:'wx'});
  const response=await host.api('projects/behavior-verification',{method:'POST',
    headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({project:p.id,task:t.id,path:file,behavior:'bad proposal cannot merge'})});
  a.equal(response.status,200);
  a.equal((await response.json()).run.status,'pass');
  const before=await post();
  a.equal(before.preview.testCount,1);
  a.equal(before.preview.checkIds,undefined);
  a.match((await post({confirmMerge:before.confirmMerge},409)).error,/통합 커밋/);
  a.equal(git('rev-parse','HEAD'),base);
  a.equal(git('status','--porcelain'),'');
  t.mergeCommit=good;
  save();
  const yes=await post();
  a.equal((await post({confirmMerge:yes.confirmMerge})).tip,good);
  a.equal(git('rev-parse','HEAD'),good);
  const done=JSON.parse(fs.readFileSync(data)).projects.find(x=>x.id===p.id).tasks[0];
  const result=done.testTimes.integrationBehavior;
  a.ok(result.ok&&result.ran&&result.finishedAt>=result.startedAt);
  a.equal(result.commit,good);
  a.equal(result.count,1);
  a.ok(done.testTimes.integrationDiff.ok);
  a.equal(git('symbolic-ref','HEAD'),ref);
  console.log('PASS project integration: failed candidate blocked, approved commit verified before Git apply');
};
