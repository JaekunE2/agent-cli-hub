'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./schedule-browser-fixture.cjs')('ko');
  const browser=await chromium.launch();
  try {
    const p=await browser.newPage({viewport:{width:320,height:680}});
    p.setDefaultTimeout(5000);
    await p.goto(app.url+'/?t=fixture&open=schedules');
    await p.waitForSelector('[data-schedule-create]:enabled');
    await p.evaluate(()=>{
      openScheduleForm({projects:[{id:'p',name:'Demo',versions:[{number:'1'},{number:'2'}],
        tasks:[{id:'t',version:'1',title:'test'}],sessionIds:['s']}],capabilities:[{id:'codex'}],activateOnSave:true});
    });
    const f=name=>p.locator(`.sch-editor [name="${name}"]`);
    const summary=p.locator('[data-sch-summary]');
    await f('name').fill('검사');
    await p.click('[data-sch-mode=project]');
    await f('projectMode').selectOption('both');
    await f('version').selectOption('1');
    await f('taskId').selectOption('t');
    await f('projectSessionPick').selectOption('sid:s');
    await f('version').selectOption('2');
    for(const id of ['taskId','projectSessionPick'])assert.equal(await f(id).inputValue(),'');
    await f('projectMode').selectOption('new');
    await p.click('[data-schedule-save]');
    assert.equal(await p.evaluate(()=>document.activeElement.name),'prompt');
    assert.equal(await f('name').inputValue(),'검사');
    await f('prompt').fill('test');
    await f('preset').selectOption('0 9 * * 0,6');
    await f('timeZone').fill('Asia/Seoul');
    await summary.filter({hasText:/주말 09:00.*Asia\/Seoul/}).waitFor();
    await p.waitForFunction(()=>document.querySelector('[name=preview]').dataset.first?.includes('9:00'));
    await f('timeZone').fill('UTC');
    assert.match(await summary.innerText(),/계산 중/);
    await p.click('[data-sch-dow="0"]');
    assert.match(await summary.innerText(),/토 09:00/);
    await f('preview').click();
    await p.locator('.sch-preview-list li').last().waitFor();
    assert.equal(await p.locator('.sch-preview-list li').count(),5);
    assert(await p.locator('.drw-panel').evaluate(el=>el.clientWidth>=el.scrollWidth));
    console.log('PASS version change, error focus, weekend, single day, timezone and expanded slots');
  } finally {await browser.close(); await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
