'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),start=require('./native-server-fixture.cjs');
async function main(){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'native-preview-'));
  const key=randomUUID(),project=randomUUID(),task='first',scope={project,task};
  fs.mkdirSync(cwd+'/data');fs.writeFileSync(cwd+'/.token',key);
  fs.writeFileSync(cwd+'/data/projects.json',JSON.stringify([{id:project,cwd,tasks:[{id:task}]}]));
  fs.writeFileSync(cwd+'/index.html','<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="tiny.css"></head><body><label id="name"><input id="user"></label><button id="go" onclick="document.querySelector(\'p\').textContent=user.value">확인</button><p></p>');
  fs.writeFileSync(cwd+'/tiny.css','p{padding:0}');
  fs.appendFileSync(cwd+'/index.html','<script>fetch("/tiny.css?request=private_path")</script>');
  const host=await start(cwd,key,null,null,true,true);
  async function post(op,b={},status=200){
    const r=await host.api('preview',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify({op,...b})});
    const v=await r.json();a.equal(r.status,status,op+' '+(v.error||''));return v;
  }
  let active;
  try{
    a((await post('setup',{...scope,suggest:true})).ready);
    await post('open',{...scope,entry:'../index.html'},404);
    const {id,lease,width,image}=await post('open',{...scope,keep:true});
    active={id,lease};a.equal(width,1280);a(image.length>100);
    await post('frame',{id},409);
    await post('heartbeat',active);
    await post('resume',{...scope,id},409);
    await post('detach',active);
    a.equal((await post('history',scope)).resumable[0].id,id);
    const resumed=await post('resume',{...scope,id});
    active={id,lease:resumed.lease};a.notEqual(resumed.lease,lease);
    await post('close',{id,lease},409);
    await require('./native-preview-style.cjs')({post,scope,active,cwd});
    await require('./native-preview-replay.cjs')({post,scope,active,cwd});
    await post('close',active);active=null;
    await post('frame',{id,lease},404);
    await require('./native-preview-video.cjs')({post,scope,cwd,host,key});
    console.log('PASS preview ownership, detach, resume, stale lease');
  }finally{
    try{if(active)await post('close',active)}finally{await host.stop(true)}
    fs.rmSync(cwd,{recursive:true,maxRetries:3});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
