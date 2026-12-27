'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const {randomUUID}=require('node:crypto');
(async()=>{
  const app=await require('./schedule-browser-fixture.cjs')('ko');
  const browser=await chromium.launch(),page=await browser.newPage();
  page.setDefaultTimeout(6000);
  try{
    const {engine,evidence}=app;
    const create=async name=>(await engine.create({name,prompt:'test',target:{projectId:'p',version:'1'},
      trigger:{kind:'interval',everyMinutes:10}})).item;
    const run=item=>engine.runNow(item.id,item.revision,randomUUID());
    const item=await create('one');
    const {run:first}=await run(item);
    const {run:second}=await run(await create('two'));
    evidence.set(first.id,{state:'uncertain'});
    await engine.tick();
    await page.goto(app.url+'/?t=fixture');
    await page.evaluate(item=>{void openScheduleHistory(item).load();},item);
    const confirm=page.locator('[data-confirm-ended]');
    await confirm.click();
    await page.click('.hub-confirm [value=cancel]');
    assert.equal(evidence.has(second.id),false);
    await confirm.click();
    await page.click('.hub-confirm [value=ok]');
    await page.getByText('사용자가 실행 종료를 확인했습니다.').waitFor();
    assert.equal(evidence.get(second.id).state,'running');
    assert.equal(engine.snapshot().runs.length,2);
    console.log('PASS user-confirmed release without replay');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
