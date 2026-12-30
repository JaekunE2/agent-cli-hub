'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const zip=require('./native-store-export-zip.cjs');
module.exports=async({h,dir,key})=>{
  const file=dir+'/data/apps.json',before=fs.readFileSync(file),app=zip.fixture(dir);
  const request=async(suffix,body,status=200,id=app.id,remote=false)=>{
    const r=await h.api('apps/'+id+'/export'+suffix,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
      headers:{'x-token':key,'content-type':'application/json',...(remote?{'x-real-ip':'192.0.2.1'}:{})}});
    a.equal(r.status,status,'export '+suffix.split('?')[0]);
    return r;
  };
  async function download(suffix,include){
    const r=await request(suffix);
    a.ok(r.headers.get('content-type')?.startsWith('application/zip'));
    a.ok(r.headers.get('content-disposition')?.startsWith('attachment'));
    a.ok(r.headers.get('cache-control')?.includes('no-store'));
    const bytes=Buffer.from(await r.arrayBuffer());
    zip.check(bytes,include);
    return bytes;
  }
  async function job(body){
    let {job}=await (await request('',body)).json();
    a.ok(job?.jobId);
    const url='?jobId='+encodeURIComponent(job.jobId);
    for(const route of ['-status','-download']){
      await request(route+url,null,404,'other');
      await request(route+url,null,403,app.id,true);
    }
    for(let i=0;i<150;i++){
      const next=(await (await request('-status'+url)).json()).job;
      a.ok(next.percent>=job.percent&&next.percent<=100&&next.jobId===job.jobId);
      job=next;
      if(job.status!=='running')break;
      await new Promise(resolve=>setTimeout(resolve,30));
    }
    a.ok(job.status==='ok'&&job.percent===100&&job.filesDone===job.filesTotal,'export completion');
    a.ok(job.browserOnly===!!body.browserOnly&&job.includeOutputs===!!body.includeOutputs);
    const bytes=await download('-download'+url,!!body.includeOutputs);
    a.equal(bytes.length,job.bytes);
    return {job,bytes};
  }
  try{
    const db=JSON.stringify({apps:[app,{id:'other',name:'Other',type:'url'}]});
    fs.writeFileSync(file,db);
    await request('-info',null,403,app.id,true);
    await request('',{browserOnly:true},403,app.id,true);
    await request('',{destDir:'relative'},400);
    await request('',{browserOnly:true,includeOutputs:'yes'},400);
    const info=await (await request('-info')).json();
    a.ok(info.hasOutputs&&info.counts.views===1&&info.counts.data===1);
    a.ok(/^share-test-share-\d{8}-\d{4}\.zip$/.test(info.fileName));
    await job({browserOnly:true});
    await download('?includeOutputs=true',true);
    const local=await zip.local(dir,info,job);
    await request('-download?jobId='+encodeURIComponent(local),null,409);
    a.ok(fs.readFileSync(file,'utf8')===db);
  }finally{fs.writeFileSync(file,before)}
};
