'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage(), errors=[],saved=[];
    p.setDefaultTimeout(3000);
    p.on('pageerror',e=>errors.push(e.message));
    const args=['','D:\\a folder\\x y','"test"','  ','a,b'];
    const state={vaultDir:'D:/mock',clis:{},skills:[],rules:[{name:'demo.md',content:'abc',targets:['agy']}],
      mcps:[{name:'demo',transport:'stdio',command:'node',args,env:{A:'••••••',B:'••••••',C:'••••••'},targets:['codex'],enabled:true}]};
    await p.route('**/api/vault',r=>r.fulfill({json:state}));
    await p.route('**/api/vault/mcp',r=>{
      saved.push(r.request().postDataJSON());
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
      await p.fill('.v-pair input[type=password]:visible','new');
      await click('dialog [type=submit]');
      await p.locator('dialog').waitFor({state:'hidden'});
      const body=saved.pop();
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
