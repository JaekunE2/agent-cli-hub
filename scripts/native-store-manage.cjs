'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key})=>{
  const file=path.join(dir,'data/apps.json'),snapshot=fs.readFileSync(file);
  const read=()=>JSON.parse(fs.readFileSync(file)).apps.find(v=>v.id==='demo');
  async function req(method,suffix,body,status=200,remote=false){
    const r=await h.api('apps'+suffix,{method,body:JSON.stringify(body),headers:{
      'content-type':'application/json','x-token':key,...(remote?{'x-real-ip':'192.0.2.1'}:{})}});
    const raw=await r.text();
    a.ok(!raw.includes('hidden-fixture'));
    a.equal(r.status,status,method+' apps'+suffix);
    return JSON.parse(raw);
  }
  const cwd=path.join(dir,'manual-app'),app={id:'DEMO',name:'첫 앱',cwd,
    outputs:{dataDir:'reports'},actions:[{id:'build',cmd:'echo ready'}]};
  fs.mkdirSync(cwd);fs.mkdirSync(cwd+'/reports');fs.writeFileSync(cwd+'/reports/example.json','{}');
  try{
    await req('POST','',app,403,true);
    await req('POST','',{...app,outputs:{viewDir:'../other'}},400);
    await req('POST','',{...app,actions:[...app.actions,...app.actions]},400);
    const first=(await req('POST','',app)).app;
    a.equal(first.id,'demo');
    await req('POST','',app,409);
    await req('PUT','/demo',{id:'bad'},400);
    await req('PUT','/absent',{name:'bad'},404);
    const edited=(await req('PUT','/demo',{name:'두 번째'})).app;
    a.equal(edited.createdAt,first.createdAt);
    a.deepEqual(edited.actions,first.actions);
    const row=res=>res.apps.find(v=>v.id==='demo');
    a.equal(row(await req('GET','')).counts,undefined);
    a.equal(row(await req('GET','?outputs=demo')).counts.data,1);
    a.equal((await req('GET','/demo')).app.latestData.name,'example.json');
    await req('POST','/import',{dir:cwd},404);
    const write=b=>fs.writeFileSync(cwd+'/app.json',JSON.stringify({...app,...b}));
    write({name:'가져옴',cwd:dir,env:{BAD:'unsafe'},schedule:{enabled:true},session:{pinnedSessionId:'other'}});
    await req('POST','/import',{dir:cwd});
    a.equal(read().name,'가져옴');a.equal(read().cwd,cwd);
    a.equal(read().session.pinnedSessionId,'');a.equal(read().schedule.enabled,false);
    a.equal(read().env.BAD,undefined);
    const draft={type:'url',settings:[{key:'PORT',type:'number',required:true}]};
    write({...draft,entryUrl:'http://guest@example.invalid:{{PORT}}/'});
    await req('POST','/import',{dir:cwd},400);
    a.equal(read().name,'가져옴');
    write({...draft,entryUrl:'http://127.0.0.1:{{PORT}}/'});
    await req('POST','/import',{dir:cwd});
    await req('PUT','/demo',{settingValues:{}},400);
    await req('PUT','/demo',{settingValues:{PORT:'8710'}});
    fs.writeFileSync(dir+'/app.json',JSON.stringify(app));
    await req('POST','/import',{dir},409);
    await require('./native-store-webapp.cjs')(req);
    console.log('PASS app registration, edit, scoped re-import, conflict and output counts');
  }finally{fs.writeFileSync(file,snapshot)}
};
