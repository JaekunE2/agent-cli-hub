'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');

const fields=require('./project-review-settings-fields.cjs');
require('./phase-fixture.cjs')(dir=>{
  const projects=[1280,390].map(w=>({id:'test'+w,name:'Review '+w,cwd:dir,goal:'',
    agent:'codex',tasks:[],termIds:[]}));
  fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects,links:{}}));
},async({open:pageAt,server})=>{
  for(const width of [1280,390]){
    const id='test'+width;
    const page=await pageAt(width,fields.options);
    const board=()=>page.evaluate(id=>openProject(id,'board'),id);
    await board();
    const open = async () => {
      await page.getByRole('button', { name: 'Project 메뉴', exact: true }).click();
      await page.getByRole('menuitem', { name: '프로젝트 검토 설정', exact: true }).click();
    };
    await page.locator('#projectLeader').waitFor({state:'attached'});
    const input = page.locator('#projectLeaderInput');
    if (!(await input.isVisible())) await page.locator('#projectLeader').click();
    await input.fill('검토 설정 변경 중인 요청');
    await page.locator('[data-leader-review]').click();
    const dialog = page.getByRole('dialog', { name: '프로젝트 검토 설정' });
    await fields(page,dialog);
    const {projects}=await (await server.api('projects?board='+id)).json();
    const current=projects.find(p=>p.id===id);
    const settings=current.reviewSettings;
    assert.equal(settings.target.agent,'agy');
    assert.equal(settings.target.account,'agy-b');
    assert.equal(current.agent,'codex');
    assert.equal(await input.inputValue(),'검토 설정 변경 중인 요청');
    assert.match(await page.locator('[data-leader-review]').textContent(),/AGY/i);
    assert.equal(settings.autoFallback, false);
    assert.equal(settings.fallbacks[0].agent, 'agy');
    assert.equal(settings.fallbacks[0].account, 'agy-b');
    assert.deepEqual(settings.fallbacks[1], { agent: 'local', serverId: 'fixture-server', model: 'qwen4:test', effort: 'auto' });
    await page.reload();
    await page.waitForFunction(()=>booted);
    await board();
    await open();
    const saved = dialog.locator('[data-review-fallbacks] fieldset').first();
    assert.equal(await saved.locator('[name=account]').isVisible(), false);
    assert.equal(await saved.locator('[name=account]').inputValue(), 'agy-b');
    await saved.locator('summary').click();
    await saved.locator('[name=account]').waitFor();
    assert.ok((await dialog.boundingBox()).width<=width);
    assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    console.log('PASS review settings, draft, account guard, CLI and local fallback order',width);
  }
}).catch(error=>{console.error(error);process.exitCode=1});
