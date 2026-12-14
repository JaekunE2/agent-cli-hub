'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']});
  try{
    const p=await browser.newPage(),errors=[];
    p.setDefaultTimeout(3200);
    p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
    await p.route('**/api/usage/accounts',r=>r.fulfill({json:{accounts:[],detected:[]}}));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>{
      state.usage={available:true,accounts:[{provider:'Claude',id:'a',label:'a',ok:false,meters:[]},
        {provider:'ChatGPT',id:'b',label:'b',ok:true,meters:[{name:'주간',usedPercent:35}]}]};
      state.features.agy=true;
      state.agySwapAccounts=[];
      state.agyQuota={};
      select({kind:'usage'});
    });
    const cursor=p.locator('.uring-grp[data-provider=cursor]');
    assert.deepEqual(await p.locator('.uring-grp[open]').evaluateAll(a=>a.map(x=>x.dataset.provider)),['codex']);
    await p.click('[data-ufilt=cursor]');
    assert.equal(await p.locator('.uring-grp').count(),1);
    assert.ok(await cursor.locator('[data-usage-connect]').isVisible());
    await p.click('[data-ufilt=all]');
    assert.equal(await cursor.getAttribute('open'),null);
    await cursor.click({position:{x:6,y:6}});
    await p.evaluate(()=>paintUsage());
    await cursor.locator('[data-usage-connect]').click();
    await p.waitForSelector('#acProvider');
    assert.equal(await p.inputValue('#acProvider'),'cursor');
    await p.keyboard.press('Escape');
    await p.evaluate(()=>{
      state.usage.accounts.push({provider:'Cursor',id:'c',label:'test',ok:true,meters:[{name:'월간',usedPercent:20}]});
      paintUsage();
    });
    assert.equal(await cursor.locator('strong').textContent(),'80%');
    await p.click('[data-ufilt=cursor]');
    assert.equal(await p.locator('.uring-grp').count(),1);
    await cursor.locator('summary').press('Enter');
    assert.equal(await cursor.getAttribute('open'),null);
    await p.click('[data-ufilt=all]');
    for(const width of [320,390,1280]){
      await p.setViewportSize({width,height:780});
      assert.ok(await p.locator('.usage-page').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'width '+width);
    }
    await p.evaluate(()=>{
      state.agySwapAccounts=[{id:'agyswap:test',name:'demo',active:true,groups:[{name:'one',weekly:20},{name:'two',weekly:30}]}];
      paintUsage();
      window.calls=[];
      openAgyDetailDrawer=id=>calls.push(id);
      openAgyUsage=()=>calls.push('query');
    });
    const box=p.locator('.uring-subgrp');
    await box.click({position:{x:5,y:30}});
    await box.locator('.uring-item').last().click();
    await box.locator('[data-usage-card]').press('Enter');
    await box.locator('[data-agy-limit]').click();
    assert.deepEqual(await p.evaluate(()=>calls),[...Array(3).fill('agyswap:test'),'query']);
    assert.deepEqual(errors,[]);
    console.log('PASS Cursor and usage groups');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
