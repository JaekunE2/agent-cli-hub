'use strict';
const assert=require('node:assert/strict');
require('./code-nav-fixture')(async({p,ta,calls,files,fits,root,width})=>{
  await ta.fill(files['main.js']+'\nlocalDraft()');
  await p.click('[data-cw-nav-btn]');
  await p.click('[data-cw-debug]');
  const log=p.locator('[data-cw-trace] textarea');
  const base='file:///D:/Work/demo/';
  await log.fill([
    'at async '+base+'lib.js:2:3',
    'at f ('+base+'lib.js:2:3)',
    '\x1b[31mmain.js(2,2): error TS123\x1b[0m',
    '  --> '+root+'\\경로 폴더\\foo.py:3:1',
    base+encodeURIComponent('경로 폴더')+'/foo.py:3:1',
    'file://remote/path.js:3','file:////server/share.js:2',
    base+'%2e%2e/secret.ts:4',base+'%2egit/config.js:1',
    'D:\\Work\\outside\\main.js(1,2): error',base+'%00bad.js:4',
    base+'one%2ftwo.ts:4',base+'%EE.js:1',
  ].join('\n'));
  const links=p.locator('[data-cw-frames] button');
  assert.deepEqual(await links.allTextContents(),['lib.js:2:3','main.js:2:2','경로 폴더/foo.py:3:1']);
  assert.ok(await fits());
  assert.equal(calls.filter(x=>x.api==='file').length,1);
  await links.first().click();
  const steps=p.locator('[data-cw-steps]');
  const check=async(pos,char)=>{
    await steps.filter({hasText:pos+' / 3'}).waitFor();
    assert.equal(await ta.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),char);
    assert.equal(await log.count(),0);
    assert.equal(await p.isVisible('[data-cw-selection]'),false);
    assert.ok(await fits());
  };
  await check(1,'p');
  await steps.locator('[data-cw-step="1"]').click();
  await check(2,'n');
  if(width<500) await p.click('[data-cw-back]');
  else await ta.press('Alt+ArrowLeft');
  await check(1,'p');
  if(width<500) await p.click('[data-cw-forward]');
  else await ta.press('Alt+ArrowRight');
  await check(2,'n');
  assert.equal(await p.isVisible('[data-cw-forward]'),false);
  assert.match(await ta.inputValue(),/localDraft/);
  await ta.press('F8');
  await check(3,'r');
  await ta.press('F8');
  await check(1,'p');
  await steps.locator('[data-cw-step="-1"]').click();
  await check(3,'r');
  await ta.press('Shift+F8');
  await check(2,'n');
  if(width<500)await steps.locator('[data-cw-end-trace]').click();
  else await ta.press('Escape');
  await steps.waitFor({state:'hidden'});
  assert.match(await ta.inputValue(),/localDraft/);
  assert.deepEqual(calls.filter(x=>x.api==='file').map(x=>x.path),Object.keys(files));
}).catch(e=>{console.error(e);process.exitCode=1});
