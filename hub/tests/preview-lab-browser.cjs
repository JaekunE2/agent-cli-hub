'use strict';
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-ui-preview-'));
  const store = { list: () => [], hidden: () => new Set() };
  fs.writeFileSync(path.join(root, 'index.html'), '<html><head></head><body><button style="width:100%;height:100%" onclick="this.textContent=42">Test</button></body></html>');
  const route = require('../preview-routes')({
    baseDir:root, projects:store, index:{ get: () => ({ cwd:root }) }, workspaceExecution:{ plan:async () => {} },
  });
  const app = await require('./browser-fixture')(store, (url,req,res) => route(url.pathname, req, res,
    (_,status,data) => { res.writeHead(status,{'Content-Type':'application/json'}); res.end(JSON.stringify(data)); }));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(7000);
  try {
    await page.goto(app.url);
    const runtime=process.env.HUB_PLAYWRIGHT;
    try {
      process.env.HUB_PLAYWRIGHT=path.join(root,'not-installed');
      await page.evaluate(() => openPreviewLab({sid:'test'}));
      await page.locator('[data-start] button:disabled').waitFor();
      await page.getByText('Hub 폴더에서 Playwright 의존성을 준비하세요.').click();
      assert.match(await page.locator('.preview-lab pre').first().innerText(),/install chromium/);
      await page.keyboard.press('Escape');
      await page.locator('.preview-lab').waitFor({state:'detached'});
    } finally {
      if(runtime===undefined)delete process.env.HUB_PLAYWRIGHT;
      else process.env.HUB_PLAYWRIGHT=runtime;
    }
    await page.evaluate(() => openPreviewLab({ sid:'test' }));
    await page.check('[name=keep]');
    await page.check('[name=record]');
    await page.click('[data-start] button');
    await page.click('[data-views] img');
    await page.getByText('기록한 동작 1개').waitFor();
    await page.reload();
    await page.evaluate(()=>openPreviewLab({sid:'test'},[],null,null,{history:true}));
    await page.getByRole('button',{name:/이어서 열기/}).click();
    await page.getByText('기록한 동작 1개').waitFor();
    await page.getByText('에이전트 실행 및 최근 검증 기록').click();
    await page.fill('[data-check] input','42');
    // Hold the frame refresh after results are displayed to reproduce a fast close.
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/preview', async route => {
      if (route.request().postDataJSON()?.op === 'frame') await gate;
      return route.continue();
    });
    await page.click('[data-check] button');
    try {
      await page.locator('[data-results] figure').nth(1).waitFor();
      assert.equal(await page.locator('[data-op=close]').isDisabled(),true);
    } finally { release(); }
    assert.equal(await page.locator('[data-results] figcaption').filter({hasText:'통과'}).count(),2);
    await page.click('[data-op=close]');
    const video = page.locator('[data-videos] a');
    await video.waitFor();
    assert.ok(await video.evaluate(async a => (await (await fetch(a.href)).blob()).size > 0));
    const file=path.join(root,'index.html');
    const initial=fs.readFileSync(file,'utf8');
    fs.writeFileSync(file,initial+'<script>throw new TypeError("not for the draft")</script>');
    await page.getByText('에이전트 실행 및 최근 검증 기록').click();
    const again=page.getByRole('button',{name:'같은 동작 재검증'}).first();
    await again.click();
    await page.locator('[data-reports] button').first().filter({hasText:'재검증 · 실패'}).waitFor();
    await page.getByText('실패 단계와 오류를 채팅 초안에 넣기').waitFor();
    fs.writeFileSync(file,initial);
    await again.click();
    await page.locator('[data-reports] button').first().filter({hasText:'재검증 · 통과'}).waitFor();
    await page.locator('.preview-lab details figcaption').filter({hasText:'통과'}).nth(1).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.preview-lab').waitFor({state:'detached'});
    fs.writeFileSync(path.join(root,'.hub-preview.json'),JSON.stringify({entry:'web/main.cjs',env:{APP_TITLE:'internal'}}));
    for(const f of ['package.json','package-lock.json'])fs.writeFileSync(path.join(root,f),'{}');
    await page.evaluate(()=>openPreviewLab({sid:'test'}));
    await page.getByLabel('Node 요청 처리 파일').waitFor();
    assert.equal(await page.inputValue('[name=entry]'),'web/main.cjs');
    assert.equal(await page.isChecked('[name=install]'),true);
    await page.click('[data-start] button');
    await page.click('.hub-confirm [value=cancel]');
    assert.equal(await page.locator('[data-views] img').count(),0);
    assert.ok(!fs.existsSync(path.join(root,'node_modules')));
    assert.deepEqual(errors,[]);
    console.log('PASS Hub UI -> localhost -> Chromium -> screenshots & video');
  } catch(e) {
    console.log(errors, await page.locator('[data-lab-status]').allTextContents()); throw e;
  } finally {
    if (await page.locator('[data-op=close]:visible').count()) {
      await page.click('[data-op=close]');
      await page.waitForSelector('[data-start]:visible').catch(() => {});
    }
    await browser.close();
    await app.close();
    fs.rmSync(root,{recursive:true, force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
