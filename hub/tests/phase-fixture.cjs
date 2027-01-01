'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const start=require('../../scripts/native-server-fixture.cjs');

module.exports=async function scenario(seed,test,{mockSsh=false,schedules=false,gitDir=''}={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-phase-'));
  const key=require('node:crypto').randomUUID();
  const old=process.env.PATH,root=process.env.SystemRoot;
  let server,browser;
  try{
    fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
    require('../../scripts/native-check-assets.cjs')().ui(dir,false);
    const data=await seed(dir);
    async function startFixture(){try{
      if(mockSsh){
        assert.ok(process.platform==='win32'&&fs.existsSync(path.join(dir,'System32/OpenSSH/ssh.exe')));
        process.env.SystemRoot=dir;
      }
      if(gitDir)assert(path.isAbsolute(gitDir)&&!gitDir.includes(path.delimiter)&&
        fs.statSync(path.join(gitDir,process.platform==='win32'?'git.exe':'git')).isFile());
      process.env.PATH=gitDir?dir+path.delimiter+gitDir:dir;
      process.env.CCD_NATIVE_RELAY='0';
      server=await start(dir,key,null,null,schedules?'schedules':'side');
    }finally{
      process.env.PATH=old;
      if(mockSsh)process.env.SystemRoot=root;
    }}
    await startFixture();
    const headers={'x-token':key,'content-type':'application/json'};
    const post=(route,b,extra)=>server.api(route,{method:'POST',headers:{...headers,...extra},
      body:Buffer.isBuffer(b)?b:JSON.stringify(b)});
    browser=await chromium.launch({headless:true,args:['--disable-gpu']});
    const errors=[];
    async function open(width,setup,isMobile=false){
      const origin='http://127.0.0.1:'+server.port;
      const page=await browser.newPage({viewport:{width,height:850},isMobile,hasTouch:isMobile,serviceWorkers:'block'});
      page.setDefaultTimeout(7500);
      page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname)});
      page.on('pageerror',e=>errors.push(e.name+':'+e.message.slice(0,100)));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0].slice(0,100))});
      await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      await setup?.(page);
      await page.goto(origin+'/?t='+key,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>typeof booted!=='undefined'&&booted);
      return page;
    }
    async function restart(){
      await stopFixture();
      await startFixture();
      start.verify(server.id,server.port);
    }
    await test({dir,data,open,get server(){return server},post,errors,restart});
    assert.deepEqual(errors,[]);
  }finally{
    if(browser)await browser.close();
    await stopFixture();
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
  async function stopFixture(){
    if(server){
      const until=Date.now()+20000;
      while((await (await server.api('overview')).json()).terms.some(t=>t.exited==null)){
        if(Date.now()>=until)throw Error('Test terminal still active. Shutdown deferred.');
        await new Promise(res=>setTimeout(res,150));
      }
      await server.stop(true);
      server=null;
    }
  }
};
