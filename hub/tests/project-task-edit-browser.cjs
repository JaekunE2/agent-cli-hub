'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-edit-'));
  const store = require('../projects')(path.join(cwd, 'projects.json'));
  const p = store.save({name:'Edit project',cwd,goal:'',agent:'codex',termIds:['2'],
    tasks:[{id:'a',title:'Original card',stage:'doing',termId:'2',detail:'old',after:[],checks:['retained']}]});
  store.save(p,{taskRun:{taskId:'a',run:{agent:'codex',source:'task',termId:'2',startedAt:Date.now()}}});
  let posts = 0;
  const fixture = await require('./browser-fixture')(store,(url,req,res)=>{
    if(url.pathname === '/api/local-llm/servers') { res.end(JSON.stringify({servers:[]})); return true; }
    if(url.pathname !== '/api/projects/task-reply') return false;
    if(req.method === 'POST') posts++;
    res.end(JSON.stringify({projectId:p.id,taskId:'a',termId:'2',agent:'codex',sessionId:'current',canSend:true,receipts:[]}));
    return true;
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage({viewport:{width:320,height:690}});
    page.setDefaultTimeout(8000);
    page.on('pageerror', e=>{throw e;});
    await page.goto(fixture.url + `/#projects:${p.id}:board`);
    await page.click('[data-task=a] .pj-title');
    await page.click('[data-drw-edit]');
    await page.fill('[name=detail]','바뀐 지시');
    await page.check('[name=prepareReply]');
    await page.click('.pj-dialog .dlg-foot .primary');
    const input = page.locator('[data-card-reply-form] textarea');
    await input.waitFor();
    assert.equal(await input.inputValue(),'바뀐 지시');
    assert.equal(posts,0);
    const updated = store.list()[0].tasks[0];
    assert.equal(updated.termId,'2');
    assert.deepEqual(updated.checks,['retained']);
    await page.keyboard.press('Escape');
    await page.click('#projectAdd');
    await page.fill('[name=title]','검증');
    await page.click('summary:has([data-check-count])');
    const box = page.locator('[name=checks]');
    for(const [value,n] of [['항목\n\n항목',3],['가'.repeat(241),1],[Array.from({length:13},(_,i)=>i).join('\n'),13]]){
      await box.fill(value);
      await page.click('.pj-dialog .dlg-foot .primary');
      assert.match(await box.evaluate(el=>el.validationMessage),new RegExp(n+'행'));
      assert.equal(await box.inputValue(),value);
    }
    await box.fill('저장\n\n<안전>');
    assert.equal(await page.locator('[data-check-preview] li').count(),2);
    await page.click('.pj-dialog .dlg-foot .primary');
    await page.locator('.pj-dialog').waitFor({state:'detached'});
    assert.deepEqual(store.list()[0].tasks.at(-1).checks,['저장','<안전>']);
    const before=store.list()[0];
    const apiExecution={agent:'local',model:'offline-model',serverId:'offline',effort:'high'};
    const local={...before.tasks.at(-1),apiExecution,agent:''};
    store.save({...before,tasks:[before.tasks[0],local]});
    await page.reload();
    await page.waitForFunction(()=>state.projects?.[0]?.tasks?.[1]?.apiExecution);
    await page.evaluate(()=>taskForm(state.projects[0],state.projects[0].tasks[1]));
    const title=page.locator('.pj-dialog [name=title]');
    await title.fill('오프라인 수정');
    assert.ok(await page.locator('.pj-dialog .dlg-foot .primary').isEnabled());
    assert.equal(await page.locator('.pj-dialog [value=delete]').getAttribute('type'),'button');
    await title.press('Enter');
    await page.locator('.pj-dialog').waitFor({state:'detached'});
    const edited=store.list()[0].tasks.at(-1);
    assert.equal(edited.title,'오프라인 수정');
    assert.deepEqual(edited.apiExecution,apiExecution);
    console.log('PASS task edit, confirm before send, valid and invalid checks, offline local card and Enter at 320px');
  } finally {
    await browser?.close();
    await fixture.close();
    fs.rmSync(cwd,{recursive:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
