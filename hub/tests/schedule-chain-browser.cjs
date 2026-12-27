'use strict';
const assert=require('node:assert/strict');
const { chromium }=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const { fixture }=require('./schedule-link-fixture.cjs');
const { createScheduleRoutes }=require('../routes-schedules');
(async()=>{
  let clean;
  const f=fixture({after:fn=>{clean=fn;}});
  const a=await f.add('collect'), b=await f.add('summary',a);
  await f.add('verify',b);
  const {run}=await f.run(a);
  await f.finish(run);
  await f.finish(f.runs()[0],'APP_FAILED',{errorSummary:'quota limit'});
  const apps=[{id:'app',name:'Daily',actions:['collect','summary','verify'].map(id=>({id,label:id}))}];
  const route=createScheduleRoutes(()=>f.engine,{apps,cli:[],activateOnSave:true},assert.fail);
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>
    route(url.pathname,url,req,res,(r,code,data)=>{
      r.writeHead(code,{'content-type':'application/json'});
      r.end(JSON.stringify(data));
    },()=>true));
  let browser;
  try{
    browser=await chromium.launch({args:['--disable-gpu']});
    const p=await browser.newPage();
    p.setDefaultTimeout(7500);
    await p.goto(app.url+'/?t=fixture&open=schedules');
    const flow=p.locator('[data-flow]');
    await flow.locator('summary').first().waitFor();
    assert.equal(await flow.count(),1);
    assert.equal(await flow.locator('li.schedule-card').count(),3);
    assert.match(await flow.locator('summary').first().textContent(),/실패·확인 1/);
    await flow.locator('summary').first().click();
    assert.equal(await flow.locator('.schedule-card').first().isVisible(),false);
    await flow.locator('summary').first().click();
    const row=p.locator('li.schedule-card').filter({has:p.getByRole('heading',{name:'summary',exact:true})});
    await row.locator('[data-schedule-action=follow]').click();
    assert.equal(await p.inputValue('[name=eventType]'),'succeeded');
    assert.equal(await p.inputValue('[name=eventSource]'),b.id);
    assert.equal(await p.inputValue('[name=appId]'),'app');
    await p.keyboard.press('Escape');
    await row.locator('[data-schedule-action=history]').click();
    await p.getByText('quota limit').waitFor();
    await p.click('[data-retry-step]');
    await p.click('.hub-confirm [value=cancel]');
    assert.deepEqual(f.starts,['collect','summary']);
    await p.click('[data-retry-step]');
    await p.click('.hub-confirm [value=ok]');
    await p.getByText('단계 재실행',{exact:true}).waitFor();
    await f.finish(f.runs()[0]);
    assert.deepEqual(f.starts,['collect','summary','summary']);
    console.log('PASS follow-up draft, failure details, cancel, retry only selected step');
  }finally{await browser?.close();await app.close();clean();}
})().catch(e=>{console.error(e);process.exitCode=1;});
