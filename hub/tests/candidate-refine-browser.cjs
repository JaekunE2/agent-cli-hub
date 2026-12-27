'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'chat-mix-'));
  const calls=[],errors=[];
  const {git,route}=require('./candidate-fixture')(root,spec=>{
    calls.push(spec.cli);
    const sha=spec.stdinText.match(/git diff --no-ext-diff --no-textconv [a-f0-9]+ ([a-f0-9]+)/)[1];
    const from=git('show',sha+':web/index.html').match(/<button.*<\/button>/)[0];
    const file=path.join(spec.cwd,'index.html');
    const original=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,original.replace('</body>',from+'</body>'));
  });
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},route);
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  try{
    await page.goto(app.url);
    const open=text=>page.evaluate(t=>openProjectCandidates(null,null,{term:1,startedAt:10},t),text);
    await open('button for mobile');
    await page.check('[name=withScreen]');
    await page.fill('[name=expected]','ready');
    await page.fill('[name=selector]','button:first-of-type');
    await page.click('[data-candidates-form] [type=submit]');
    await page.locator('[data-candidate-apply]').nth(1).waitFor();
    await page.keyboard.press('Escape');
    await open('2번을 기준으로 1번의 버튼만 가져와');
    const form=page.locator('[data-refine]');
    await form.waitFor();
    assert.equal(await form.locator('[name=agent]').inputValue(),'claude');
    assert.deepEqual(calls,[]);
    await form.locator('button').click();
    await page.locator('[data-candidate-apply]').nth(2).waitFor();
    assert.deepEqual(calls,['claude']);
    assert.match(git('show','HEAD:web/index.html'),/original/);
    await page.locator('[data-candidate-apply]').nth(2).click();
    await page.click('.hub-confirm [value=ok]');
    await page.getByText('선택한 후보를 작업 브랜치에 적용했습니다.').waitFor();
    assert.match(git('show','HEAD:web/index.html'),/claude.*codex/);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});}
})().catch(e=>{console.error(e);process.exitCode=1;});
