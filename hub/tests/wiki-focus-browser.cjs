'use strict';
const assert=require('node:assert/strict');
process.env.ACH_LANG='ko';
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';

require('./phase-fixture.cjs')(require('./wiki-components-fixture.cjs').seed,async({open})=>{
  for(const width of [390,1280]){
    const p=await open(width,null,width===390);
    const q=s=>p.locator(s).first();
    const enter=async s=>{await q(s).waitFor();await q(s).press('Enter')};
    const key=k=>p.keyboard.press(k);
    const focus=s=>p.locator(s+':focus').waitFor({timeout:4000});
    await require('./wiki-focus-drawers.cjs')({p,key,focus,enter,q});
    for(const project of [false,true]){
      const id=project?'demo':'team',title='Page '+width;
      await p.evaluate(async({id,project})=>{
        const {showWiki}=await import('/group-wiki.js');
        document.querySelector('#launchWiki').onclick=()=>showWiki({id,name:'QA'},document.body,project);
      },{id,project});
      await enter('#launchWiki');
      await enter('[data-add]');
      await focus('[data-title]');
      await q('[data-title]').fill(title);
      await enter('[data-more]');
      await key('Tab');
      await focus('[data-format]');
      await key('ArrowDown');
      await focus('.wiki-rich');
      await p.keyboard.insertText(title);
      await key('Shift+Tab');await focus('[data-more]');
      await key('Tab');await focus('.wiki-rich');
      await key('Tab');await focus('[data-note-mode]');
      await key('Tab');await focus('[data-note-save]');
      await key('Enter');
      const heading='.wiki-heading h2';
      await focus(heading);
      assert.equal(await q(heading).innerText(),title);
      await key('Tab');await focus('[data-library]');
      await enter('[data-delete]');
      await key('Escape');
      await focus('[data-delete]');
      await require('./wiki-focus-archive.cjs')({p,key,focus,enter,q,heading});
      await enter('[data-note-mode]');
      await q('textarea.group-note-editor').fill('- [ ] One\n- [ ] Two '+width);
      await enter('[data-note-save]');await focus(heading);
      const second=p.locator('.group-note-preview .wk-check').nth(1);
      const prior=await second.elementHandle();
      await second.press('Space');
      await p.waitForFunction(box=>!box.isConnected,prior);
      assert.ok(await second.evaluate(box=>box.checked&&box===document.activeElement));
      await key('Escape');
      await focus('#launchWiki');
      console.log('PASS',width,id,'HTML editor, save, delete, undo, history, restore, purge, checkbox and return focus');
    }
  }
}).catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/wiki-focus-\w+\.cjs:\d+/g)?.slice(0,3));process.exitCode=1});
