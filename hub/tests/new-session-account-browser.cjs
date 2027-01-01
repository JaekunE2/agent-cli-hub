'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage({viewport:{width:390,height:605}});
    const events=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(4400);
    await p.goto(app.url+'/#home');
    await p.waitForFunction(()=>booted);
    await p.route('**/api/usage/accounts',r=>{
      events.push(r.request().method());
      return r.fulfill({json:{detected:[],accounts:[]}});
    });
    await p.route('**/api/fs/dirs*',r=>{
      const current=new URL(r.request().url()).searchParams.get('path');
      return r.fulfill({json:{current,dirs:[{name:'next',path:current+'/next'}]}});
    });
    await p.evaluate(()=>openNewTermDrawer('D:/work',null,'claude'));
    await p.click('#nManageAcc');
    await p.waitForSelector('#acProvider');
    assert.equal(await p.inputValue('#acProvider'),'claude');
    await p.selectOption('#acProvider','codex');
    assert.ok(await p.isVisible('#acCodex'));
    assert.equal(await p.isVisible('#acLabel'),false);
    await p.selectOption('#acProvider','gemini');
    assert.equal(await p.isVisible('#acCodex'),false);
    assert.equal(await p.isVisible('[data-f=apiKey]'),true);
    await p.keyboard.press('Escape');
    await p.click('#nPickDir');
    await p.click('.fp-dir-name');
    await p.waitForFunction(()=>document.querySelector('#fpChosen')?.textContent.endsWith('/next'));
    await p.keyboard.press('Escape');
    assert.equal(await p.inputValue('#nCwd'),'D:/work');
    await p.click('#nPickDir');
    await p.click('[data-fp-pick]');
    assert.equal(await p.inputValue('#nCwd'),'D:/work/next');
    assert.deepEqual(events,['GET']);
    assert.deepEqual(errors,[]);
    console.log('PASS account setup visibility, no credential writes, nested folder and cancel');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
