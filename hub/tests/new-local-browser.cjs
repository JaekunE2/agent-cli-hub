'use strict';
const assert = require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,390,1260]){
      const p=await browser.newPage({viewport:{width,height:750}});
      const errors=[],sent=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(4800);
      await p.route('**/api/local-llm/servers*',r=>r.fulfill({json:{
        servers:['left','right'].map(id=>({id,label:id,models:['common']})),efforts:['auto','high']
      }}));
      await p.route('**/api/structured-chat*',r=>{
        if (r.request().method()==='POST') sent.push(r.request().postDataJSON());
        return r.fulfill({json:{error:'fixture'},status:400});
      });
      await p.goto(app.url+'/#home');
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        state.features.localLlm=true;
        openNewTermDrawer('D:/Work',null,'local');
      });
      await p.click('#nLocalOptions summary');
      await p.selectOption('[data-local-server]','right');
      await p.selectOption('[data-local-level]','high');
      await p.waitForSelector('#nOk:enabled');
      assert.match(await p.innerText('.nt-summary summary'),/right/);
      await p.click('#nOk');
      await p.waitForSelector('#nOk:enabled');
      assert.deepEqual(sent,[{action:'create',cwd:'D:/Work',group:'',agent:'local',serverId:'right',account:'common',effort:'high'}]);
      assert.deepEqual(errors,[]);
      console.log('PASS explicit server, duplicate model names and effort',width);
    }
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
