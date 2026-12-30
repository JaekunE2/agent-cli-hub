'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key})=>{
  const file=path.join(dir,'data/apps.json'),before=fs.readFileSync(file);
  const cwd=path.join(dir,'isolated outputs'),id='outputs-fixture';
  const outputs={viewDir:'views',viewGlob:'*.html',dataDir:'data',dataGlob:'*.json'};
  const api=(url,method='GET',remote=false)=>h.api('apps/'+id+'/'+url,{
    method,headers:{'x-token':key,...(remote?{'x-real-ip':'192.0.2.1'}:{})}});
  const get=async(url,method)=>{
    const r=await api(url,method);a.equal(r.status,200,url);return r.json();
  };
  fs.mkdirSync(cwd+'/views',{recursive:true});
  fs.mkdirSync(cwd+'/data');
  const name='결과.json',query='data?file='+encodeURIComponent(name);
  fs.writeFileSync(cwd+'/data/'+name,JSON.stringify({items:[
    {title:'Alpha'},{title:'Beta'},{title:'Alpha 2'}],token:'fixture'}));
  for(const s of ['data/credentials.json','data/.env.json','hidden'])fs.writeFileSync(cwd+'/'+s,'{}');
  fs.linkSync(cwd+'/hidden',cwd+'/data/link.json');
  fs.writeFileSync(cwd+'/views/report.html','<h1>report</h1>');
  const old=cwd+'/views/old.html',then=new Date(Date.now()-40*86400000);
  fs.writeFileSync(old,'old');fs.utimesSync(old,then,then);
  try{
    fs.writeFileSync(file,JSON.stringify({apps:[{id,type:'report',cwd,outputs}],sources:[]}));
    const list=await get('files');
    a.deepEqual(list.data.map(x=>x.name),[name]);
    a.deepEqual(list.views.map(x=>x.name),['report.html','old.html']);
    const row=await get('data?file=latest&q=alpha&limit=1');
    a.equal(row.file,name);a.deepEqual(row.data.items,[{title:'Alpha'}]);
    a.equal(row.data.token,'[REDACTED]');
    for(const url of ['view','view/report.html','view?file=report.html']){
      const r=await api(url);a.equal(r.status,200);
      a.match(r.headers.get('content-security-policy'),/sandbox/);
      a.equal(await r.text(),'<h1>report</h1>');
    }
    for(const url of ['data?file=..%2Ffoo.json','view?file=..%2Ffoo.html']){
      a.equal((await api(url)).status,403);
    }
    a.equal((await api(query,'DELETE',true)).status,403);
    const entry={id,type:'report',cwd,outputs};
    fs.writeFileSync(file,JSON.stringify({apps:[entry,{...entry,id:'shared'}]}));
    a.equal((await api(query,'DELETE')).status,409);
    a.equal((await h.api('apps/'+id+'?purgeOutputs=1',{method:'DELETE'})).status,409);
    fs.writeFileSync(file,JSON.stringify({apps:[entry]}));
    a.ok(fs.existsSync(cwd+'/data/'+name));
    a.equal((await api('data?file=credentials.json','DELETE')).status,404);
    a.deepEqual((await get('data?olderThanDays=30','DELETE')).deleted,['old.html']);
    a.deepEqual((await get(query,'DELETE')).deleted,[name]);
    a.ok(fs.existsSync(cwd+'/data/credentials.json'));
    a.equal((await api(query)).status,404);
    console.log('PASS output files, filters, sandbox, traversal and deletion guards');
  }finally{fs.writeFileSync(file,before)}
};
