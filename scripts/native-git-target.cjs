'use strict';
const a=require('node:assert/strict'),path=require('node:path');
module.exports=async(fixture,data,req,run)=>{
  const {host,key,cwd:base}=fixture,{dir,file}=data;
  const term='712',cwd=path.join(dir,'folder'),ownerTerm=term;
  const {id,cli}=require('./native-history-data.cjs')(base,true);
  const fs=require('node:fs');
  fs.writeFileSync(cli,fs.readFileSync(cli,'utf8').replace('"private-folder"',JSON.stringify(cwd)));
  const pty=async(route,body)=>{
    const res=await fetch('http://127.0.0.1:'+host.id.ptyPort+route,{headers:{'x-token':key},
      ...(body?{method:'POST',body:JSON.stringify({id:term,...body})}:{})});
    a.equal(res.status,200);
    return res.json();
  };
  const code="process.stdin.setRawMode(true);process.stdin.on('data',b=>{if(b.toString().includes('!'))process.exit(0)});console.log('sample-git-ready');setTimeout(()=>process.exit(0),180000)";
  await pty('/spawn',{cmd:process.execPath,args:['-e',code],cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    meta:{agent:'codex',sessionId:id(1),status:'idle',cwd}});
  const info=async()=> (await pty('/info')).terms.find(t=>t.id===term);
  const {startedAt}=await info();
  const owner={term,startedAt};
  const post=async(opts,status=200)=>{
    const res=await host.api('git/target',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({...owner,...opts})});
    a.equal(res.status,status);
    return res.json();
  };
  try{
    const loc=await req('target',owner,200,'local');
    a.equal(loc.cwd,cwd);
    a.equal(loc.revision,0);
    const view=await req('review',{ownerTerm,resolveStarted:startedAt});
    a.match(view.root,/^hub-git\//);
    const q={ownerTerm,ownerStarted:startedAt,cwd:view.root,targetRevision:0,file};
    a.match((await req('diff',q)).diff,/\+three/);
    a.match((await req('diff',{...q,cwd},200,'local')).diff,/\+three/);
    await req('diff',{...q,ownerStarted:1},409);
    await req('diff',{...q,targetRevision:1},409);
    await req('review',{ownerTerm,resolveStarted:1},409);
    a.equal((await post({revision:0,cwd:dir})).revision,1);
    await post({revision:0,reset:true},409);
    if(process.argv.includes('--branch-only'))return await require('./native-git-write.cjs')(fixture,data,{id:term,startedAt});
    await req('review',{cwd:view.root},403);
    a.equal((await post({revision:1,reset:true})).cwd,cwd);
    a.equal((await req('workspace',{cwd:dir},200,'local')).count,1);
    console.log('PASS Git session, local + paired diff, pinned scope, stale guards and reset');
    await require('./native-git-context.cjs')({host,base,cwd,dir,file,pty,code,id,term,owner,run});
  }finally{
    const t=await info();
    if(t?.exited===null&&t.startedAt===startedAt&&(await pty('/buf?id='+term)).buf.includes('sample-git-ready'))
      await pty('/write',{data:'!'});
    for(let i=0;i<100&&(await info())?.exited===null;i++)await new Promise(r=>setTimeout(r,30));
  }
};
