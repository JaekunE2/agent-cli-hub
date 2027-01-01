'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [1280,360]){
      const app=await require('./wiki-fixture')();
      let p;
      try{
        p=await browser.newPage({viewport:{width,height:780},hasTouch:width<500});
        const errors=[];
        p.on('pageerror',e=>errors.push(e.message));
        p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
        p.setDefaultTimeout(5000);
        await p.goto(app.url+'/?open=t:1&tab=chat');
        const q=s=>p.locator(s).first();
        const click=s=>q(s).click();
        const option=async s=>{
          if(await q('.wk-options').isHidden())await click('[data-more]');
          await click(s);
        };
        const command=async name=>{
          if(await q('.wiki-tools').isHidden())await option('[data-style]');
          await click('[data-cmd='+name+']');
        };
        const open=async()=>{
          await click('[data-chat-tools]');
          await p.getByRole('menuitem',{name:'그룹 위키'}).click();
          await q('[data-add]').waitFor();
        };
        const edit='[data-note-mode]', save='[data-note-save]', source='[data-source]';
        const waitText=async text=>p.locator('.group-note-preview:visible').filter({hasText:text}).waitFor();
        const confirm=ok=>click('.hub-confirm [value='+(ok?'ok':'cancel')+']');
        await open();
        for(const name of ['Draft A','Draft B']){
          await click('[data-add]');
          assert.equal(await q('[data-title]').inputValue(),'');
          await q('[data-title]').fill(name);
          await q('.group-note-editor').fill(name+' text');
          await click('.wiki-path [data-page=home]');
        }
        for(const name of ['Draft A','Draft B']){
          if(width<500)await click('.wiki-layout summary');
          await p.locator('[data-draft]').filter({hasText:name}).click();
          assert.equal(await q('.group-note-editor').inputValue(),name+' text');
          await click(edit);
          await confirm(true);
        }
        assert.equal(await p.locator('[data-draft]').count(),0);
        await click('[data-add]');
        await q('[data-title]').fill('Spec');
        const field=q('.group-note-editor');
        await field.fill('text');
        await field.selectText();
        await command('bold');
        assert.equal(await field.inputValue(),'**text**');
        await command('undo');
        assert.equal(await field.inputValue(),'text');
        await command('redo');
        assert.equal(await field.inputValue(),'**text**');
        await click('[data-more]');
        await q('[data-format]').selectOption('html');
        await option(source);
        await q('.group-note-editor').fill('<h2>Alpha</h2><p><b>First</b></p><table><tr><td>Cell</td></tr></table><script>bad()</script><img src="no"><a href="javascript:bad()" data-page="home">Test</a>');
        await click('[data-preview]');
        assert.equal(await q('.wiki-preview td').innerText(),'Cell');
        assert.equal(await p.locator('.wiki-preview :is(script,img,a[href],[data-page])').count(),0);
        await click('[data-preview]');
        await option(source);
        assert.equal(await q('.wiki-rich b').innerText(),'First');
        const rich=q('.wiki-rich');
        const original=await rich.innerText();
        await rich.focus();
        await p.keyboard.press('Control+End');
        await p.keyboard.insertText('!');
        const edited=await rich.innerText();
        assert.notEqual(edited,original);
        await click('[data-preview]');
        await click('[data-preview]');
        await command('undo');
        assert.equal(await rich.innerText(),original);
        await command('redo');
        assert.equal(await rich.innerText(),edited);
        await command('undo');
        await click(save);
        await waitText('Alpha');
        await click(edit);
        await q('.wiki-rich').fill('Beta');
        await p.keyboard.press('Escape');
        await q('.wiki-layout').waitFor({state:'detached'});
        await open();
        await q('.wiki-layout details[open]').waitFor();
        await click('[data-draft]');
        await q('.wiki-rich:visible').waitFor();
        assert.equal(await q('.wiki-rich').innerText(),'Beta');
        await click(edit);
        await confirm(false);
        assert.equal(await q('.wiki-rich').innerText(),'Beta');
        await click(edit);
        await confirm(true);
        await waitText('Alpha');
        await click(edit);
        await q('.wiki-rich').fill('Gamma');
        await p.keyboard.press('Control+s');
        await waitText('Gamma');
        await click('[data-history]');
        await click('[data-version]');
        assert.equal(await q('.wiki-rich b').innerText(),'First');
        await click(save);
        await waitText('Alpha');
        await click('[data-delete]');
        await confirm(false);
        await waitText('Alpha');
        await click('[data-delete]');
        await confirm(true);
        await click('[data-undo-delete]');
        await waitText('Alpha');
        await click('[data-delete]');
        await confirm(true);
        await q('[data-undo-delete]').waitFor();
        await p.keyboard.press('Escape');
        await open();
        await q('[data-bin]').waitFor();
        const filters=await p.locator('.wiki-filters button').evaluateAll(buttons=>buttons.map(b=>{
          const text=document.createRange();
          text.selectNodeContents(b);
          return [b.offsetHeight,new Set([...text.getClientRects()].map(r=>r.top)).size];
        }));
        assert.equal(filters.length,3);
        assert.ok(filters.every(([h,lines])=>lines===1&&h===filters[0][0]&&(width>500||h>=44)));
        assert.ok(await q('[data-bin]').evaluate(b=>b.getBoundingClientRect().left>=
          b.closest('details').querySelector('input').getBoundingClientRect().right));
        await click('[data-bin]');
        await click('[data-purge]');
        await confirm(false);
        await click('[data-restore]');
        await waitText('Alpha');
        assert.equal(await q('.wiki-layout').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
        await click('[data-note-use]');
        const input=await q('[data-chat-prompt]').inputValue();
        assert.match(input,/First/);
        assert.doesNotMatch(input,/bad\(|<h2>/);
        assert.deepEqual(errors,[]);
        console.log('PASS',width);
      }finally{try{await p?.close()}finally{await app.close()}}
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e.message.split('?')[0],e.stack?.match(/wiki-recovery-browser\.cjs:\d+/)?.[0]);process.exitCode=1})
