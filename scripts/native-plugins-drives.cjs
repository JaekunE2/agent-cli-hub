'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,key,host,api,cmd,fake,base})=>{
  const page=await fetch(base+'/',{headers:{'x-token':key}});
  const html=await page.text();
  a.equal(page.status,200,html.slice(0,120));
  for(const path of ['drives/ui.js','drives/drive.js','requests/ui.js']){
    a.ok(html.includes('/plugins/'+path),path);
    a.equal((await fetch(base+'/plugins/'+path,{headers:{'x-token':key}})).status,200);
  }
  a.equal((await fetch(base+'/plugins/drives/server.js',{headers:{'x-token':key}})).status,404);
  const state=(await api(null,200,{},{} ,'overview')).pluginState;
  a.equal(state.requestsInbox.open,0);
  a.equal(state.drive,true);a.equal(state.drives[0].label,'test');
  const servers=await api(null,200,{},{} ,'drives');
  a.ok(servers.drives.every(d=>d.server&&d.total===10000));
  const drive=(...args)=>cmd('drive','--drive','test',...args);
  const list=JSON.parse(await drive('ls','--json'));
  a.equal(list.length,1);a.equal(list[0].name,'note.txt');
  a.equal(await drive('cat','note.txt'),'test note.txt');
  const local=await drive('get','note.txt');
  a.equal(fs.readFileSync(local,'utf8'),'test note.txt');
  a.notEqual(await drive('get','note.txt'),local);
  const r=await host.api('netdrive/file?path=q&d=test&t='+key);
  a.equal(r.headers.get('content-type'),'application/octet-stream');
  a.equal(await r.text(),'test q');
  a.ok(fake.calls.every(({headers,url})=>!url.searchParams.has('t')&&!headers['x-token']&&!headers.cookie));
  const count=fake.calls.length;
  for(const bad of ['../top','D:\\private','a/../../private','name:stream','..'])
    await api(null,400,{path:bad},{},'netdrive/file');
  await api(null,403,{path:'q'},{'x-real-ip':'192.0.2.1'},'netdrive/file');
  await api(null,404,{},{},'netdrive/unknown');
  a.equal(fake.calls.length,count);
  await api(null,502,{path:'redirect'},{},'netdrive/file');
  fs.writeFileSync(dir+'/up.txt','upload');
  await a.rejects(drive('put','up.txt'));
  await drive('put','up.txt','--overwrite','--to','docs');
  a.equal(fake.calls.at(-1).raw.toString(),'upload');
  a.equal(fake.calls.at(-1).url.searchParams.get('path'),'docs/up.txt');
  await drive('mkdir','docs');await drive('mv','docs','other');
  await drive('job-status','job','진행중');
  a.equal(JSON.parse(fake.calls.at(-1).raw).phase,'running');
  console.log('PASS synthetic drives API, web assets and CLI');
};
