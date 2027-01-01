'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
require('./phase-fixture.cjs')(dir=>{
  fs.writeFileSync(dir+'/session-groups.json',JSON.stringify({version:1,
    groups:[{id:'a',name:'Team'},{id:'b',name:'Other'}],
    assignments:{'term:750':'a','term:751':'b'},groupOrders:{}}));
},fixture=>require('./w1-visual-pty.cjs')(fixture,async spawn=>{
    const one=await spawn({agent:'codex',title:'test 1'});
    const two=await spawn({agent:'codex',title:'test 2'});
    assert.deepEqual([one.id,two.id],['750','751']);
    let sends=0;
    for(const width of [1280,390,1200,360]){
      const p=await fixture.open(width,async page=>{
        await page.route('**/api/term/send',r=>{sends++;return r.abort()});
      },width<500);
      await p.evaluate(id=>select({kind:'term',id},'chat',true),one.id);
      const q=s=>p.locator(s).first();
      const input=q('[data-chat-prompt]');
      await input.fill('기존 요청');
      if(width>=1000){
        await q('[data-sgrp-drag=a]').click({button:'right'});
        await p.getByRole('menuitem',{name:'그룹 위키'}).click();
        if(width===1280){
          await q('[data-note-mode]').click();
          await q('.group-note-editor').fill('# Goals\n- [[Plan]]');
          await q('[data-note-save]').click();
        }
      }else{
        await p.tap('#btnMenu');
        await q('[data-sgrp-note=a]').tap();
      }
      await q('.group-note-preview').waitFor();
      assert.match(await q('.group-note-preview').innerText(),/Goals/);
      await q('.wiki-link').click();
      if(width===1280){
        assert.equal(await q('[data-title]').inputValue(),'Plan');
        await q('.group-note-editor').fill('roadmap');
        await q('[data-note-save]').click();
      }
      await p.getByRole('heading',{name:'Plan',exact:true}).waitFor();
      if(width<500)await q('.wiki-layout summary').click();
      await q('.wiki-layout input[type=search]').fill('roadmap');
      assert.equal(await p.locator('.wiki-layout nav button').count(),1);
      await q('.wiki-layout nav button').click();
      await q('[data-note-use]').click();
      assert.match(await input.inputValue(),/기존 요청[\s\S]*Team[\s\S]*roadmap/);
      assert.doesNotMatch(await input.inputValue(),/Goals/);
      await q('[data-chat-tools]').click();
      await p.getByRole('menuitem',{name:'그룹 위키'}).click();
      await q('.group-note-preview').waitFor();
      await p.keyboard.press('Escape');
      await q('.group-note-preview').waitFor({state:'detached'});
      if(width<500) await p.tap('#btnMenu');
      await q('[data-sgrp-note=b]').click();
      await q('.group-note-preview').waitFor();
      assert.equal(await q('[data-note-use]').isVisible(),false);
      assert.equal(sends,0);
      assert.deepEqual(fixture.errors,[]);
      await p.close();
      console.log('PASS group note',width);
    }
})).catch(e=>{console.error(e.message.split('Call log')[0].split('?')[0],e.stack?.match(/session-group-note-browser\.cjs:\d+/)?.[0]);process.exitCode=1});
