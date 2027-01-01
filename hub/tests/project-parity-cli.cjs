'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
const wait=async fn=>{
  for(let i=0;i<150;i++){if(await fn())return;await require('node:timers/promises').setTimeout(80)}
  a.fail('Synthetic CLI timed out');
};
(async()=>{
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'native-launch-'));
  const dir=tmp.path,key=require('node:crypto').randomUUID(),old=process.env.PATH;
  let server,browser;
  try{
    const work=path.join(dir,'work');
    fs.mkdirSync(work);
    require('../../scripts/native-check-assets.cjs')().ui(dir,false);
    fs.writeFileSync(dir+'/.token',key,{flag:'wx'});
    fs.writeFileSync(dir+'/config.json',JSON.stringify({versionStorageDir:dir+'/versions',remote:'off'}));
    const cli='native-binding-cli.cjs';
    fs.copyFileSync(require.resolve('../../scripts/'+cli),work+'/'+cli);
    fs.writeFileSync(work+'/project-test','');
    fs.writeFileSync(work+'/restart-test','');
    fs.writeFileSync(dir+'/codex.cmd','@echo off\r\n"'+process.execPath+'" "'+cli+'"\r\n');
    try{
      Object.assign(process.env,{PATH:dir,CCD_NATIVE_RELAY:'0',CCD_USAGE_DIR:dir,TEMP:dir,TMP:dir});
      server=await require('../../scripts/native-server-fixture.cjs')(dir,key,null,null,true);
    }finally{process.env.PATH=old}
    const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
    browser=await chromium.launch({args:['--disable-gpu']});
    const post=async(route,body)=>{
      const r=await server.api('projects'+route,{method:'POST',headers:{'x-token':key,
        'content-type':'application/json'},body:JSON.stringify(body)});
      const v=await r.json();a.equal(r.status,200,v.error||route);return v;
    };
    for(const width of [1280,390]){
      await require('./project-parity-pty.cjs')({browser,server,work,key,post,width,wait,a});
      console.log('PASS CLI queue ordering, cancel, retry and reopen',width);
    }
  }finally{
    await browser?.close();
    if(server){
      fs.writeFileSync(dir+'/work/mock-complete','');
      try{await wait(async()=>!(await(await server.api('overview')).json()).terms.some(t=>t.exited===null))}
      finally{await server.stop(true)}
    }
    tmp.remove();
  }
})().catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});
