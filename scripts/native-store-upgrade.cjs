'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,app,dir,post,manifest,write,put})=>{
  const read=()=>JSON.parse(fs.readFileSync(path.join(dir,'data/apps.json'))).apps.find(v=>v.id===app.id);
  const installed=read();
  a.equal(installed.session.autoMatchCwd,false);
  a.equal(installed.schedule.enabled,false);
  a.equal(installed.env.BAD,undefined);
  a.equal(fs.existsSync(path.join(installed.cwd,'.env.local')),false);
  fs.mkdirSync(path.join(installed.cwd,'data'));
  fs.writeFileSync(path.join(installed.cwd,'data/state.txt'),'preserved');
  for(const url of ['apps','apps/'+app.id]){
    const r=await h.api(url);
    a.equal(r.status,200);
    const raw=await r.text();
    a.ok(raw.includes(app.id)&&!raw.includes('fixture-only'));
  }
  const runs=path.join(dir,'data/app-runs.json');
  a.equal(fs.existsSync(runs),false);
  fs.writeFileSync(runs,JSON.stringify({[app.id]:[{status:'running'}]}));
  try{await post({digest:(await post()).digest,update:true},400)}
  finally{fs.unlinkSync(runs)}
  manifest.type='url';manifest.entryUrl='http://127.0.0.1:'+h.port;
  write();
  await post({digest:(await post()).digest,update:true},409);
  a.equal(read().cwd,installed.cwd);
  delete manifest.type;delete manifest.entryUrl;
  manifest.version='2';
  write();
  const preview=await post({update:true});
  a.equal(preview.installedId,app.id);
  a.ok(!JSON.stringify(preview).includes('fixture-only'));
  const next=await post({digest:preview.digest,update:true});
  a.equal(next.id,app.id);
  a.equal(next.updated,true);
  const v2=read();
  a.equal(v2.version,'2');
  a.ok(v2.env.KEY==='fixture-only');
  a.equal(fs.readFileSync(path.join(v2.cwd,'data/state.txt'),'utf8'),'preserved');
  manifest.id='swapped';
  write();
  await post({digest:(await post()).digest,update:true},409);
  manifest.id='review';write();
  put('setup.ps1','exit 3');
  const blocked=await post();
  a.equal(blocked.hasSetup,true);
  await post({digest:blocked.digest,update:true},400);
  a.equal(read().cwd,v2.cwd);
};
