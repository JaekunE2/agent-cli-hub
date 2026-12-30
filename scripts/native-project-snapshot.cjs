'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({h,key,cwd})=>{
  a.ok(path.basename(cwd).startsWith('pj-read-'));
  const post=async(body,status=200)=>{
    const r=await h.api('projects',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(body)});
    const v=await r.json();a.equal(r.status,status,v.error);return v.project;
  };
  const work=path.join(cwd,'repo'),root=path.join(cwd,'versions');
  fs.mkdirSync(work);
  fs.writeFileSync(cwd+'/config.json',JSON.stringify({versionStorageDir:root}),{flag:'wx'});
  const item='/작업 파일.md';
  fs.writeFileSync(work+item,'first');
  fs.mkdirSync(work+'/node_modules');
  fs.mkdirSync(work+'/.git');
  const {id,revision}=await post({name:'snap',cwd:work,agent:'codex',termIds:[],tasks:[]});
  await post({id,revision,snapshotVersion:'../x'},400);
  const first=await post({id,revision,snapshotVersion:'1.0.0',versionGoal:'기준'});
  const one=first.versions[0];
  a.match(one.snapshotId,/^[a-f0-9-]{36}$/);
  const dir=path.join(root,'snapshots',id,'1.0.0',one.snapshotId);
  a.equal(fs.readFileSync(dir+item,'utf8'),'first');
  a.deepEqual(fs.readdirSync(dir),[item.slice(1)]);
  fs.writeFileSync(work+item,'second');
  await post({id,revision,restoreVersion:'1.0.0'},409);
  const restored=await post({id,revision:first.revision,restoreVersion:'1.0.0'});
  const target=restored.versions[0].workspace;
  a.ok(target.startsWith(root+path.sep));
  a.equal(fs.readFileSync(target+item,'utf8'),'first');
  a.equal(fs.readFileSync(work+item,'utf8'),'second');
  const latest=await post({id,revision:restored.revision,snapshotVersion:'1.0.1',sourceVersion:'1.0.0',
    plannedTasks:[{id:'next',title:'검증',detail:'',after:[],stage:'planned'}]});
  a.equal(fs.readFileSync(latest.versions[1].workspace+item,'utf8'),'first');
  a.equal(latest.tasks[0].autoExclude,true);
  a.equal(latest.tasks[0].version,'1.0.1');
  a.deepEqual(fs.readdirSync(work+'/.git'),[]);
  console.log('PASS snapshot, source restore, explicit workspace and no branch creation');
};
