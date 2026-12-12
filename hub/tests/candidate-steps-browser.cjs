'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'candidate-steps-'));
  const prompts=[],accounts=[],errors=[];
  const input='sample-value-127';
  const html='<head></head><body style="margin:0"><input id="query" style="display:block;width:100%;height:40vh"><button id="run" style="width:100%;height:50vh" onclick="if(document.getElementById(\'query\').value.length===16)this.innerText=42">Go</button></body>';
  const {route,cwd,git,hub}=require('./candidate-fixture')(root,null,spec=>{
    prompts.push(spec.stdinText);
    accounts.push(spec.accountId);
    const changed=html.replace('<input','<div><input').replace('<button','</div><button');
    fs.writeFileSync(path.join(spec.cwd,'index.html'),spec.stdinText.includes('밝은 화면') || spec.stdinText.includes('3번째 클릭 실패 · 요소 없음')?changed:changed.replace('id="run"','id="other"'));
  });
  hub.projectAccounts={list:cli=>cli==='codex'?[{id:'selected',label:'Selected account'}]:[]};
  fs.writeFileSync(path.join(cwd,'index.html'),html);
  git('commit','-qam','form');
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},route);
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(35000);
  try{
    await page.goto(app.url);
    await page.evaluate(()=>openProjectCandidates(null,null,{term:1,startedAt:10},'test form'));
    await page.selectOption('[name=second]','codex');
    const settings=page.locator('[data-candidates-form] details fieldset:visible');
    for (const [i,direction] of ['밝은 화면','어두운 화면'].entries()){
      await settings.nth(i).locator('select').selectOption('selected');
      await settings.nth(i).locator('input').fill(direction);
    }
    await page.check('[name=withScreen]');
    await page.click('[data-record-steps]');
    const img=page.locator('[data-views] img');
    const click=async ratio=>{
      await img.waitFor();
      const {width,height}=await img.boundingBox();
      await img.click({position:{x:width/2,y:height*ratio}});
    };
    await click(.2);
    await page.getByText('기록한 동작 1개').waitFor();
    await page.fill('[data-fill] input',input);
    await page.click('[data-fill] button');
    await page.getByText('기록한 동작 2개').waitFor();
    await click(.6);
    await page.getByText('기록한 동작 3개').waitFor();
    await page.fill('[data-check] input','42');
    await page.getByText('이 동작으로 후보 검증').click();
    await page.locator('[data-clear-steps]').waitFor();
    assert.equal(await page.locator('[data-candidates-form] ol li').count(),3);
    assert.ok(!(await page.locator('[data-candidates-form] form').innerText()).includes(input));
    assert.equal(await page.inputValue('[name=expected]'),'42');
    await page.check('[name=repair]');
    await page.click('[data-candidates-form] [type=submit]');
    await page.locator('.candidate-screens img').nth(5).waitFor({state:'attached'});
    assert.equal(prompts.length,3);
    assert.deepEqual(accounts,['selected','selected','selected']);
    assert.equal(prompts.filter(p=>p.includes('밝은 화면')).length,1);
    assert.equal(prompts.filter(p=>p.includes('어두운 화면')).length,2);
    assert.match(prompts.at(-1),/3번째 클릭 실패 · 요소 없음/);
    assert.ok(prompts.every(s=>!s.includes(input) && s.includes('query')));
    assert.equal(await page.locator('[data-candidate-apply]').count(),2);
    assert.match(await page.locator('.candidate-screens').innerText(),/3번째 클릭 실패 · 요소 없음/);
    assert.equal(await page.locator('.candidate-screens figcaption').filter({hasText:'통과'}).count(),4);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.deepEqual(errors,[]);
    console.log('PASS recorded click/fill/click in nested worktrees, failure location, private input, PC/mobile');
  }catch(e){
    console.error(errors,await page.locator('[data-lab-status],[data-candidates-status],.candidate-screens').allTextContents());throw e;
  }finally{await browser.close();await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});}
})().catch(e=>{console.error(e);process.exitCode=1;});
