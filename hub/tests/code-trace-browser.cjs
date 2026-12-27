'use strict';
const assert=require('node:assert/strict');
require('./code-nav-fixture')(async({p,ta,calls,files,fits,root})=>{
  await p.click('[data-cw-nav-btn]');
  await p.click('[data-cw-debug]');
  const log=p.locator('[data-cw-trace] textarea');
  await log.fill('at run (D:\\Work\\other\\lib.js:2:1)\n../escape.ts:3\nfile://host/x.js:7\n.git/config.js:1\n/tmp/run.js:9');
  await p.getByText(/열 수 있는 오류 위치가 없습니다/).waitFor();
  await log.fill([
    'user text stays local','at run ('+root+'\\lib.js:2:3)',
    './lib.js:2:3','File "경로 폴더/foo.py", line 3, in func',
    'D:\\Work\\demo-other\\wrong.ts:4:2','src/../wrong.ts:4','unknown:404',
  ].join('\n'));
  const links=p.locator('[data-cw-frames] button');
  assert.deepEqual(await links.allTextContents(),['lib.js:2:3','경로 폴더/foo.py:3']);
  assert.ok(await fits());
  assert.equal(calls.length,2);
  await links.first().click();
  await p.locator('[data-cw-line-badge]').getByText('L2',{exact:true}).waitFor();
  assert.equal(await ta.inputValue(),files['lib.js']);
  assert.equal(await ta.evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd)),'p');
  assert.equal(await log.count(),0);
  await p.click('[data-cw-nav-btn]');
  await p.click('[data-cw-debug]');
  assert.equal(await log.inputValue(),'');
  await log.fill('File "경로 폴더/foo.py", line 3');
  await links.first().click();
  await p.locator('[data-cw-line-badge]').getByText('L3',{exact:true}).waitFor();
  assert.equal(await ta.inputValue(),files['경로 폴더/foo.py']);
  await ta.press('Control+g');
  await p.locator('[data-cw-goto]').fill('1');
  await p.press('[data-cw-goto]','Enter');
  assert.equal(await ta.evaluate(x=>x.selectionStart),0);
  assert.ok(await fits());
  await p.click('[data-cw-nav-btn]');
  await p.click('[data-cw-debug]');
  await p.evaluate(()=>{window.confirmHubMessage=async()=>true});
  const writes=[];
  await p.route('**/api/term/new',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{id:'9',startedAt:123,debugPython:'C:/Python Test/python.exe'}})});
  await p.route('**/api/term/send',r=>{writes.push(r.request().postDataJSON());return r.fulfill({json:{ok:true}})});
  await p.click('[data-cw-pdb]');
  await p.waitForFunction(()=>!document.querySelector('[data-cw-pdb]')?.disabled);
  assert.equal(writes[0].cwd,root);
  assert.equal(writes[1].expectedStartedAt,123);
  assert.equal(writes[1].text,'"C:/Python Test/python.exe" -m pdb "./경로 폴더/foo.py"');
  assert.deepEqual(calls.filter(x=>x.api==='file').map(x=>x.path),Object.keys(files));
}).catch(e=>{console.error(e);process.exitCode=1});
