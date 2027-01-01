'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
async function wait(test){
  for(let i=0;i<120;i++){
    if(await test())return;
    await require('node:timers/promises').setTimeout(100);
  }
  a.fail('Non-Git fixture timeout');
}
async function run(browser,width){
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'native-launch-'));
  const dir=tmp.path,key=require('node:crypto').randomUUID();
  const work=path.join(dir,'folder'),root=path.join(dir,'versions');
  let h,p;
  try{
    fs.mkdirSync(work);
    require('../../scripts/native-check-assets.cjs')().ui(dir,false);
    fs.writeFileSync(dir+'/.token',key,{flag:'wx'});
    fs.writeFileSync(dir+'/config.json',JSON.stringify({versionStorageDir:root,remote:'off'}));
    fs.copyFileSync(require.resolve('../../scripts/native-project-diff-cli.cjs'),dir+'/mock.cjs');
    fs.writeFileSync(dir+'/codex.cmd','@echo off\r\n"'+process.execPath+'" "%~dp0mock.cjs"\r\n');
    const env={PATH:dir,CCD_NATIVE_RELAY:'0',CCD_USAGE_DIR:dir,TEMP:dir,TMP:dir};
    const old=Object.keys(env).map(k=>[k,process.env[k]]);
    try{
      Object.assign(process.env,env);
      h=await require('../../scripts/native-server-fixture.cjs')(dir,key,null,null,true);
    }finally{
      for(const [k,v] of old)if(v===undefined)delete process.env[k];else process.env[k]=v;
    }
    const origin='http://127.0.0.1:'+h.port,errors=[],mobile=width===390;
    p=await browser.newPage({viewport:{width,height:850},isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
    p.setDefaultTimeout(7000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])});
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
    await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    const use=b=>mobile?b.tap():b.press('Enter');
    await require('./project-nongit-run.cjs')({dir,key,work,root,p,origin,h,a,use,wait});
    a.deepEqual(errors,[]);
    console.log('PASS non-Git reply, comparison, recovery and version workspaces',width);
  }finally{
    await p?.close();
    if(h){
      fs.writeFileSync(dir+'/mock-complete','');
      await wait(async()=>!(await(await h.api('overview')).json()).terms.some(t=>t.exited===null));
      await h.stop(true);
    }
    tmp.remove();
  }
}
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  try{for(const width of [1280,390])await run(b,width)}
  finally{await b.close()}
})().catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});
