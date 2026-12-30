'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({relay,api,files,version,cwd,next,run})=>{
  const sid=next.sid,url='transcript/verification';
  const remote=relay.request;
  const doc=await remote('full',null,200,'/api/transcript?id='+sid,'GET');
  const schedule=await remote('full',null,200,'/api/schedules','GET');
  a.equal(schedule.capabilities.readOnly,true);
  a.equal(schedule.capabilities.cli.length,3);
  a.ok(schedule.capabilities.cli.every(v=>v.label&&v.referenceMode&&!v.accountIds&&!v.accounts));
  a.ok(!JSON.stringify(schedule).includes('pj-read-'));
  const saved=doc.verificationRuns[0];
  a.equal(saved.id,run.id);
  a.match(saved.path,/^hub-file\//);
  a.equal(JSON.stringify(doc.verificationRuns).includes('pj-read-'),false);
  await remote('full',next,409,'/api/'+url);
  const same={...next,path:saved.path,previousId:run.id};
  await remote('readonly',same,403,'/api/'+url);
  const repeat=await remote('full',same,200,'/api/'+url);
  a.equal(repeat.run.group,run.group);a.equal(repeat.run.path,saved.path);
  await remote('full',{sid},403,'/api/transcript/behavior-verification');
  const row={sid,at:1,stamp:next.stamp};
  const html={...row,path:files[1],kind:'html',version:await version(files[1]),
    criteria:{expected:'Title',outside:10},evidence:{actual:'Title',outside:22}};
  const {run:changed}=await api(url,html);
  a.equal(changed.status,'fail');a.equal(changed.evidence.outsideChanged,true);
  const image={...row,path:files[2],kind:'image',version:await version(files[2]),
    criteria:{regions:[{x:0,y:0,w:1,h:1}],color:'red',baseline:{width:10,height:20,all:2,outside:3}},
    evidence:{scope:'inside',colorCheck:true},thumbnail:'data:image/png;base64,YWJj'};
  const {run:ok}=await api(url,image);
  a.equal(ok.status,'pass');a.equal(ok.thumbnail,image.thumbnail);
  await api(url,{...image,kind:'data',criteria:{expected:1},evidence:{actual:1}},409);
  image.criteria.regions[0].x=0.9;
  await api(url,image,400);
  const dir=cwd+'/data',file=dir+'/verification-runs.json';
  const backups=()=>fs.readdirSync(dir).filter(p=>p.includes('.damaged-'));
  const original=fs.readFileSync(file,'utf8'),damaged='[null,'+original.slice(1);
  fs.writeFileSync(file,damaged);
  for(let i=0;i<2;i++)await api(url,{...html,evidence:{actual:'Title',outside:10},previousId:'missing-id'},409);
  a.equal(backups().length,0);
  const repaired=await api(url,{...html,evidence:{actual:'Title',outside:10},previousId:changed.id});
  a.equal(repaired.run.status,'pass');
  const copies=backups();
  a.equal(copies.length,1);
  a.equal(fs.readFileSync(dir+'/'+copies[0],'utf8'),damaged);
  a.ok(JSON.parse(fs.readFileSync(file)).some(r=>r.id===ok.id));
  console.log('PASS relay alias and permissions, HTML, image regions and lossless history repair');
};
