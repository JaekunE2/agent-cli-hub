'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
module.exports=async test=>{
  if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'leader-'));
  const dir=path.join(tmp.path,'hub'),key=require('node:crypto').randomUUID(),old=process.env.PATH;
  let server,browser,mock;
  try{
    fs.mkdirSync(dir);
    fs.writeFileSync(dir+'/.token',key,{flag:'wx'});
    require('../../scripts/native-check-assets.cjs')().ui(dir,false);
    mock=await require('./project-leader-provider.cjs')(dir);
    if(process.argv.includes('--recovery'))mock.recovery=require('./project-leader-recovery.cjs').seed(mock,dir);
    try{
      Object.assign(process.env,{PATH:dir,CCD_NATIVE_RELAY:'0',CCD_USAGE_DIR:dir,TEMP:dir,TMP:dir});
      // Side instances disable dispatch. Use a fresh home, synthetic CLI and loopback workers.
      server=await require('../../scripts/native-server-fixture.cjs')(dir,key,null,null,true);
    }finally{process.env.PATH=old}
    const send=async(route,body,method='POST',status=200)=>{
      const r=await server.api('projects'+route,{method,headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
      const v=await r.json();
      a.equal(r.status,status,v.error||route);
      return v;
    };
    browser=await chromium.launch({args:['--disable-gpu']});
    const page=await browser.newPage({viewport:{width:1280,height:940},serviceWorkers:'block'});
    const origin='http://127.0.0.1:'+server.port,errors=[];
    page.setDefaultTimeout(7000);
    page.on('response',r=>{if(r.status()>=400)errors.push([r.request().method(),new URL(r.url()).pathname,r.status()])});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    const open=async id=>{
      await page.goto(origin+'/?t='+key+'#projects:'+id+':board');
      await page.waitForFunction(()=>booted);
      await page.locator('.pj-board').waitFor();
    };
    await test({page,open,send,server,dir,...mock});
    a.deepEqual(errors,[]);
    a.equal((await (await server.api('overview')).json()).terms.length,0);
  }finally{
    await browser?.close();
    mock?.close();
    if(server)await server.stop(true);
    tmp.remove();
  }
};
