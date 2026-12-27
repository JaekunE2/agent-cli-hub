'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
(async()=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'chat-candidates-'));
  const {route,git,hub}=require('./candidate-fixture')(root);
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},route);
  const browser=await chromium.launch();
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(18000);
  try {
    await page.goto(app.url);
    await page.evaluate(()=>openProjectCandidates(null,null,{term:1,startedAt:10},'button for mobile'));
    await page.waitForSelector('[data-candidates-form] form');
    assert.equal(await page.inputValue('[data-candidates-form] input[name=path]'),'page.test.cjs');
    await page.check('[name=withScreen]');
    await page.fill('[name=selector]','button');
    await page.fill('[name=expected]','ready');
    await page.click('[data-candidates-form] button[type=submit]');
    await page.locator('.candidate-screens img').nth(3).waitFor({state:'attached'});
    await page.click('[data-screen-device=mobile]');
    assert.equal(await page.locator('.candidate-screens [data-screen=mobile]:visible').count(),2);
    await page.click('[data-screen-device=desktop]');
    assert.equal(await page.locator('.candidate-screens [data-screen=desktop]:visible').count(),2);
    assert.equal(await page.locator('.candidate-screens figcaption').filter({hasText:'통과'}).count(),4);
    await page.click('[data-compare-view]');
    await page.click('[data-start] button');
    const images=page.locator('[data-views] img');
    await images.nth(1).waitFor();
    for (let i=0;i<2;i++) {
      await images.nth(i).click();
      await page.waitForFunction(count=>document.querySelector('[data-count]').textContent.split('1개').length>count,i+1);
    }
    await page.fill('[data-check] input','ready');
    await page.click('[data-check] button');
    await page.locator('[data-results] figcaption').nth(3).waitFor();
    assert.equal(await page.locator('[data-results] figcaption').filter({hasText:'통과'}).count(),4);
    await page.click('[data-op=close]');
    await page.waitForSelector('[data-start]:visible');
    await page.keyboard.press('Escape');
    assert.match(git('show','HEAD:web/index.html'),/original/);
    await page.getByText('후보끼리 파일 조합').click();
    await page.getByText('web/design.css',{exact:true}).click();
    await page.getByText('조합하고 다시 테스트').click();
    await page.locator('[data-candidate-apply]').nth(2).waitFor();
    await page.locator('.candidate-screens img').nth(5).waitFor({state:'attached'});
    assert.equal(await page.locator('.candidate-screens figcaption').filter({hasText:'통과'}).count(),6);
    assert.match(git('show','HEAD:web/index.html'),/original/);
    await page.locator('[data-candidate-apply]').nth(2).click();
    await page.click('.hub-confirm [value=ok]');
    await page.getByText('선택한 후보를 작업 브랜치에 적용했습니다.').waitFor();
    assert.match(git('show','HEAD:web/index.html'),/codex/);
    assert.match(git('show','HEAD:web/design.css'),/claude/);
    hub.terms.get('1').startedAt++;
    assert.equal((await fetch(app.url+'/api/projects/candidates?term=1&startedAt=10')).status,409);
    assert.deepEqual(errors,[]);
    console.log('PASS chat candidates, nested Git, replay, apply, stale timestamp');
  } catch(e) {
    console.error(errors,await page.locator('[data-candidates-status],[data-lab-status],[data-candidates-results]').allTextContents());
    throw e;
  } finally {
    if(await page.locator('[data-op=close]:visible').count()){
      await page.click('[data-op=close]').catch(()=>{});
      await page.waitForSelector('[data-start]:visible',{timeout:5000}).catch(()=>{});
    }
    await browser.close();await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
