'use strict';
const assert = require('node:assert/strict');
require('./phase-fixture.cjs')(dir=>require('../../scripts/native-history-data.cjs')(dir,true),async ({open,post,server})=>{
  assert.equal((await post('ui-prefs',{theme:'light',style:'default'})).status,200);
  const theme=async()=> (await (await server.api('ui-prefs')).json()).prefs.theme;
  for (const width of [320,390,760,768,1280,1320]) {
    const p=await open(width,null,width<500);
    await p.goto(new URL('/?open=appearance',p.url()).href);
    await p.waitForFunction(()=>booted&&!uiPrefsRead);
    const select=p.locator('#hubTheme');
    if (width===320) {
      // Interrupt the first save, then let the new page sync with the real server.
      const gate=Promise.withResolvers();
      await p.route('**/api/ui-prefs',async r=>{await gate.promise;await r.abort();},{times:1});
      try {
        assert.equal(await select.inputValue(),'light');
        const save=p.waitForRequest(r=>r.url().endsWith('/api/ui-prefs')&&r.method()==='POST');
        await select.selectOption('matrix');
        assert.equal((await save).postDataJSON().theme,'matrix');
        await p.waitForFunction(()=>localStorage.getItem('ach-matrix-pending'));
        assert.equal(await theme(),'light');
        await p.reload();
      } finally {gate.resolve();}
      assert.equal(await select.inputValue(),'matrix');
      await p.evaluate(()=>window.__hubSyncUiPrefs());
      await p.waitForFunction(()=>!localStorage.getItem('ach-matrix-pending'));
      assert.equal(await theme(),'matrix');
      const invalid=await post('ui-prefs',{theme:'invalid'});
      assert.equal(invalid.status,200);
      assert.equal((await invalid.json()).prefs.theme,'matrix');
    }
    await p.waitForFunction(()=>document.documentElement.dataset.theme==='matrix');
    assert.equal(await select.inputValue(),'matrix');
    assert(await p.getByRole('switch',{name:'버튼과 전송 효과'}).isVisible());
    assert(await p.locator('#hubStyle').isHidden());
    assert(await p.getByRole('combobox',{name:'숫자 비'}).isVisible());
    assert(await p.locator('.settings-index').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await p.evaluate(()=>select({kind:'home'}));
    await p.locator('.h-hero [data-hopen-new]').waitFor();
    await p.waitForSelector('.ax-land');
    assert.equal(await p.locator('canvas.ax-land:visible').count(),1);
    assert(await p.locator('.ax-land').evaluate(el=>{
      const hero=el.parentElement.getBoundingClientRect();
      const word=el.parentElement.querySelector('.ax-word').getBoundingClientRect();
      const btn=el.parentElement.querySelector('button').getBoundingClientRect();
      const hit=document.elementFromPoint(btn.x+btn.width/2,btn.y+btn.height/2);
      return word.bottom<=btn.top && word.right<hero.right && btn.bottom<=hero.bottom &&
        hit?.closest('button')===el.parentElement.querySelector('button') && getComputedStyle(el).pointerEvents==='none';
    }));
    assert.equal(await p.locator('.ax-rain').count(),1);
    for (const view of ['home','calendar','apps','gpu','projects','usage','vault','search']) {
      await p.evaluate(kind=>select({kind}),view);
      assert(await p.locator('#view').evaluate((el,kind)=>state.sel.kind===kind && el.childElementCount>0 && el.scrollWidth<=el.clientWidth+1,view),view+' '+width);
    }
    console.log('PASS Matrix', width);
    await p.close();
  }
  console.log('PASS Matrix sync, validation and responsive layouts');
}).catch(e=>{console.error(e);process.exitCode=1;});
