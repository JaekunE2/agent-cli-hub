'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage(), errors=[],saved=[],previews=[];
    p.setDefaultTimeout(3000);
    p.on('pageerror',e=>errors.push(e.message));
    const args=['','D:\\a folder\\x y','"test"','  ','a,b'];
    const state={vaultDir:'D:/mock',clis:{},skills:[],rules:[{name:'demo.md',content:'abc',targets:['agy']}],
      mcps:[{name:'demo',transport:'stdio',command:'node',args,env:{A:'••••••',B:'••••••',C:'••••••'},targets:['codex'],enabled:true}]};
    await p.route('**/api/vault',r=>r.fulfill({json:state}));
    await p.route('**/api/vault/mcp',r=>{
      const request=r.request().postDataJSON();
      if(request.preview){
        previews.push(request);
        const row={version:1,source:'codex',enabled:true,targets:['codex'],transport:'stdio',env:3,headers:0};
        return r.fulfill({json:{before:row,after:{...row,version:2,env:2},updateProof:'reviewed-'+previews.length}});
      }
      saved.push(request);
      return r.fulfill({json:{ok:true,state}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>select({kind:'vault'}));
    const click=s=>p.locator(s).first().click();
    for (const width of [320,390,768,1366]){
      await p.setViewportSize({width,height:710});
      await click('[data-vtab=mcp]');
      await click('[data-v-edit-mcp]');
      assert.ok(await p.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
      assert.equal(await p.locator('.v-pair input[type=password]:visible').count(),0);
      await p.locator('.v-pair select').nth(1).selectOption('change');
      await p.locator('.v-pair select').nth(2).selectOption('remove');
      const editor=p.locator('dialog.v-edit'),review=p.locator('dialog.hub-confirm');
      const value=editor.locator('.v-pair input[type=password]:visible');
      for(const text of ['draft-value','new']){
        await value.fill(text);
        if(text==='new')await editor.locator('[type=submit]').click();
        else await value.press('Enter');
        await review.waitFor();
        assert.ok(await review.locator('[value=cancel]').evaluate(b=>b===document.activeElement));
        assert.equal(saved.length,0);
        assert.deepEqual(previews.at(-1).env,{B:text});
        assert.match(await review.innerText(),/환경 변수 3개[\s\S]*환경 변수 2개/);
        assert.doesNotMatch(await review.innerText(),/draft-value|new|••••••/);
        if(text==='new')break;
        await p.keyboard.press('Enter');
        await review.waitFor({state:'detached'});
        assert.equal(await value.inputValue(),text);
        assert.ok(await value.evaluate(input=>input===document.activeElement));
      }
      await review.locator('[value=ok]').click();
      await review.waitFor({state:'detached'});
      await editor.waitFor({state:'detached'});
      assert.equal(saved.length,1);
      const body=saved.pop();
      assert.equal(previews.length,2);
      const {preview,...confirmed}=previews[1];
      assert.equal(preview,true);
      assert.deepEqual(body,{...confirmed,updateProof:'reviewed-2'});
      previews.length=0;
      assert.deepEqual(body.args,args);
      assert.deepEqual(body.env,{B:'new'});
      assert.deepEqual(body.keepEnv,['A']);
    }
    await click('[data-vtab=skills]');
    await click('#vNewSkill');
    await p.fill('dialog [name=name]','check-draft');
    const ta=p.locator('dialog textarea');
    assert.match(await ta.inputValue(),/name: check-draft/);
    await ta.fill('draft');
    assert.ok(await p.locator('dialog [type=submit]').isDisabled());
    await p.keyboard.press('Escape');
    await click('#vNewSkill');
    assert.equal(await ta.inputValue(),'draft');
    await p.keyboard.press('Escape');
    await click('[data-vtab=harness]');
    await click('#vNewRule');
    await p.fill('dialog [name=name]','demo');
    assert.ok(await p.locator('dialog [type=submit]').isDisabled());
    assert.deepEqual(errors,[]);
    console.log('PASS vault arguments, variable editing, draft and duplicate guard');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
