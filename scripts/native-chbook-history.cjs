'use strict';
const assert=require('node:assert/strict');
const {chromium,devices}=require('../hub/node_modules/playwright');
module.exports=async function mobile(fixedUrl,cookie,id){
  const browser=await chromium.launch({args:['--disable-gpu']});
  const seen=new Set(),failed=new Set(),errors=[];
  try{
    const ctx=await browser.newContext({...devices['Pixel 5']});
    const split=cookie.indexOf('=');
    await ctx.addCookies([{name:cookie.slice(0,split),value:cookie.slice(split+1),url:fixedUrl,httpOnly:true}]);
    const page=await ctx.newPage();
    page.setDefaultTimeout(10000);
    const origin=new URL(fixedUrl).origin;
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    page.on('pageerror',e=>errors.push(e.name));
    page.on('response',res=>{
      const path=new URL(res.url()).pathname.split('/api/')[1];
      if(path&&/^[a-z/-]+$/.test(path)){
        seen.add(path);
        if(res.status()>=400)failed.add(res.status()+' '+path);
      }
    });
    await page.goto(fixedUrl+'?open=session:'+id+'&tab=chat');
    const answer=page.getByText('답변 179',{exact:true}).first();
    await answer.waitFor();
    await page.reload();
    await answer.waitFor();
    assert(seen.has('transcript')&&!Array.from(failed).some(v=>v.endsWith(' transcript')));
    await page.locator('[data-read-only-chat]').first().waitFor({timeout:2500});
    assert.equal(await page.evaluate(()=>window.HUB_RELAY_READONLY),true);
    const smart=page.locator('button.smart-switch').first();
    await smart.waitFor({state:'attached',timeout:2500});
    assert(await smart.isDisabled());
    assert.match(await smart.getAttribute('title'),/읽기 전용/);
    assert.deepEqual([...failed],[]);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile native CHBook history and reload');
  }catch(e){
    console.error('Mobile history',e.name,'routes',[...seen],'failed',[...failed],'errors',errors);
    throw Error('Mobile relay history failed');
  }finally{await browser.close()}
};
