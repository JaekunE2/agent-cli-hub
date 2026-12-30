'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({sid,file,api,h,cwd,relay,files})=>{
  const transcript='transcript?id='+sid,verify='transcript/verification';
  const version=async(target=file)=>{
    const res=await h.api('artifact-file?session='+sid+'&path='+encodeURIComponent(target));
    a.equal(res.status,200);await res.text();
    const tag=res.headers.get('etag');a.match(tag,/^"\d+-\d+-\d+"$/);
    return tag;
  };
  const doc=await api(transcript),stamp=doc.messages[1].ts;
  a.deepEqual(doc.verificationRuns,[]);
  const row={sid,at:1,stamp,path:file,kind:'data',version:await version(),
    criteria:{expected:1},evidence:{actual:0}};
  await api(verify,{...row,at:0,stamp:doc.messages[0].ts},409);
  await api(verify,{...row,stamp:'old'},409);
  await api(verify,{...row,path:file+'.other'},409);
  await api(verify,{...row,evidence:{actual:-1}},400);
  const [x,y]=await Promise.all([api(verify,row),api(verify,row)]);
  a.equal(x.run.id,y.run.id);a.equal(x.run.status,'fail');
  const first=await api(transcript+'&ifTag='+doc.etag);
  a.deepEqual(first.verificationRuns,[x.run]);
  a.equal((await api(transcript+'&ifTag='+first.etag)).unchanged,true);
  const open=async()=>(await api('overview')).attention.filter(v=>v.event===x.run.id);
  a.equal((await open()).length,1);
  fs.writeFileSync(file,'[1]');
  await api(verify,row,409);
  const next={...row,version:await version(),previousId:x.run.id,evidence:{actual:1}};
  await api(verify,{...next,criteria:{expected:4}},409);
  const {run}=await api(verify,next);
  a.equal(run.status,'pass');a.equal(run.group,x.run.group);
  a.equal(run.previousId,x.run.id);
  a.equal((await open()).length,0);
  const after=await api(transcript+'&ifTag='+first.etag);
  a.deepEqual(after.verificationRuns,[run,x.run]);
  await require('./native-evidence-checks.cjs')({relay,api,files,version,cwd,next,run});
  console.log('PASS artifact version, response binding, duplicate saves, history cache and resolved alerts');
};
