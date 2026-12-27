'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:1280,height:820}});
    p.setDefaultTimeout(4500);
    await require('./ui-catalog/mock.cjs')(p,app.url,'light');
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.evaluate(()=>{state.termsTab='recent';select({kind:'terms'});});
    const button=p.getByRole('button',{name:'세션 새로고침',exact:true});
    await button.waitFor();
    let count=0,fail=false;
    await p.route('**/api/recent?*',r=>{
      if(!r.request().url().includes('fresh=1'))return r.fallback();
      count++;
      if(fail)return r.abort();
      return r.fulfill({json:{sessions:[{sessionId:'recent-1',title:'방금 읽은 세션 '+count,agent:'codex',cwd:'D:/demo',mtime:Date.now()}]}});
    });
    await button.click();
    await p.locator('.ptr-pill.complete').waitFor();
    await p.locator('#termsBody').getByText('방금 읽은 세션 1').first().waitFor();
    await p.locator('#side [data-session-menu]').first().click();
    await p.getByRole('menuitem',{name:'세션 새로고침',exact:true}).click();
    await p.locator('#termsBody').getByText('방금 읽은 세션 2').first().waitFor();
    assert.equal(count,2);
    fail=true;
    await button.click();
    await p.locator('.ptr-pill:has-text("실패")').waitFor();
    await p.locator('#termsBody').getByText('방금 읽은 세션 2').first().waitFor();
    assert.equal(await button.isEnabled(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS desktop list, sidebar and retained rows after failure');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
