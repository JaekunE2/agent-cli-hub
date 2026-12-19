'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'app-check-'));
  fs.mkdirSync(path.join(root,'tests'));
  fs.writeFileSync(path.join(root,'tests/demo.test.js'),"require('node:test')('works',()=>{});");
  fs.writeFileSync(path.join(root,'index.html'),'<button style="width:100%;height:100vh" onclick="this.textContent=42">Test</button>');
  const apps=['demo','other'].map(id=>({id,name:id,type:'report',cwd:root,actions:[]}));
  const store=require('../verification-runs').createVerificationRuns(path.join(root,'checks.json'));
  const hub={baseDir:root,appsMod:()=>({loadStore:()=>({apps})}),verificationRuns:store,
    verifyProjectBehavior:require('../project-verification').createProjectVerification(store,async()=>{}),
    workspaceExecution:{plan:async()=>{}}};
  const preview=require('../preview-routes')(hub);
  const api=require('../routes-system').createSystemRoutes(hub);
  let previewId;
  const fixture=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    const send=(_,status,data)=>{
      if(p==='/api/preview' && data.port && data.id)previewId=data.id;
      res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));return true};
    const p=url.pathname;
    if(p==='/api/apps')return send(res,200,{apps});
    if(p.endsWith('/files'))return send(res,200,{views:[]});
    if(p.endsWith('/behavior-verification'))return api.handleSystemRoutes(p,url,req,res,null,send,()=>true);
    return preview(p,req,res,send);
  });
  const browser=await chromium.launch(),page=await browser.newPage();
  try{
    page.setDefaultTimeout(15000);
    await page.goto(fixture.url+'/#home');
    await page.evaluate(()=>viewApps('demo'));
    await page.click('[data-app-verify]');
    await page.click('[data-new-behavior] summary');
    const run = page.locator('[data-new-behavior] [type=submit]');
    await page.fill('[name=behavior]','demo success');
    await page.fill('[data-new-behavior] [name=path]','tests/not-a-test.js');
    await page.getByText(/상대 경로만 지원/).waitFor();
    assert.ok(await run.isDisabled());
    await page.fill('[data-new-behavior] [name=path]','tests/missing.test.js');
    await page.locator('[data-path-feedback]').filter({hasText:/찾을 수 없|발견하지 못/}).waitFor();
    assert.ok(await run.isDisabled());
    await page.selectOption('[data-test-options]','tests/demo.test.js');
    await page.fill('[name=behavior]','demo success');
    await page.click('[data-new-behavior] [type=submit]');
    await page.locator('[data-behavior-runs] .badge.ok').waitFor();
    await page.click('[data-behavior-repeat]');
    await page.waitForFunction(()=>document.querySelectorAll('[data-behavior-runs] details code[title]').length===2);
    await page.click('[data-preview-lab]');
    await page.check('[name=keep]');
    await page.click('[data-start] button');
    await page.click('[data-views] img');
    await page.locator('[data-count]').filter({hasText:'1개'}).waitFor();
    await page.fill('[data-check] input','42');
    await page.click('[data-check] button');
    await page.locator('[data-results] figure').nth(1).waitFor();
    await page.click('[data-op=close]');
    await page.locator('[data-start]:visible').waitFor();
    previewId=null;
    await page.keyboard.press('Escape');
    await page.click('[data-screen-history]');
    await page.locator('[data-reports] button').first().filter({hasText:'통과'}).waitFor();
    assert.equal((await page.evaluate(()=>previewRequest({appId:'other',op:'history'}))).reports.length,0);
    assert.equal(store.forApp('other',root).length,0);
    console.log('PASS app test, repeat, PC/mobile history, app isolation');
  } finally {
    if(previewId) await fetch(fixture.url+'/api/preview',{
      method:'POST',body:JSON.stringify({op:'close',id:previewId})
    }).catch(()=>{});
    await browser.close();
    await fixture.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
