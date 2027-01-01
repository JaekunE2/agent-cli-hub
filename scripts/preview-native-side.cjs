'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
async function preview(test){
  const interactive=!test;
  process.chdir(path.resolve(__dirname,'..'));
  const dir=fs.mkdtempSync(path.resolve('dist/preview-'));
  const key=require('node:crypto').randomBytes(32).toString('hex');
  let server,browser;
  try{
    process.env.TMP=process.env.TEMP=dir;
    process.env.CCD_NATIVE_RELAY='0';
    if(interactive||!process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='1';
    for(const name of ['HUB_DIR','CCD_BASE','CCD_TOKEN','CCD_HARNESS'])delete process.env[name];
    require('./native-check-assets.cjs')().ui(dir,false);
    fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
    fs.writeFileSync(path.join(dir,'config.json'),'{}');
    const fixture=interactive?null:require('./native-history-data.cjs')(dir,true);
    server=await require('./native-server-fixture.cjs')(dir,key,null,null,'side');
    assert(![7777,7779].includes(server.port));
    assert(![7777,7779].includes(server.id.ptyPort));
    browser=await chromium.launch({headless:!interactive,args:['--disable-gpu']});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const origin='http://127.0.0.1:'+server.port;
    const auth=await page.request.get(origin+'/api/auth/cookie',{headers:{'x-token':key},maxRedirects:0});
    assert.equal(auth.status(),200);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    page.on('console',m=>{if(m.type()==='error')errors.push([m.type(),new URL(m.location().url||origin).pathname])});
    await page.goto(origin);
    await page.waitForFunction(()=>booted);
    if(interactive){
      console.log('Isolated Rust preview. Close the preview browser to finish.');
      if(browser.isConnected())await require('node:events').once(browser,'disconnected');
    }else{
      await test(page,server,key,dir,fixture.id(1));
      assert.deepEqual(errors,[],JSON.stringify(errors));
      console.log('PASS Rust side preview, mobile and desktop, zero browser errors');
    }
  }finally{
    if(browser?.isConnected())await browser.close();
    if(server)await server.stop(true);
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});
  }
}
module.exports=preview;
if(require.main===module)preview(process.argv.includes('--open')?null:require('./check-side-browser.cjs')).catch(e=>{console.error(e.name,e.message.split('\n')[0]);process.exitCode=1});
