'use strict';
const assert=require('node:assert/strict');
require('./editor-fixture')(async({p,ta,edit,save,open,hooks,writes,hold})=>{
  const first=hold(),started=hold(),second=hold();
  hooks.write=async({key,body,send})=>{
    if (key==='a.js' && body.expectedHash==='v0') {
      started.resolve();
      await first.promise;
      return send({hash:'v1'});
    }
    if (key==='b.js')second.resolve();
    return send({hash:key==='a.js'?'v2':'b1'});
  };
  await open();
  await edit('first\nline');
  const btn=p.locator('[data-cw-save]');
  const status=p.locator('[data-cw-dirty]');
  await btn.click();
  await started.promise;
  assert.equal(await status.textContent(),'저장 중…');
  assert.ok(await btn.isDisabled());
  await edit('second');
  await btn.click();
  assert.equal(await status.textContent(),'저장 대기 중');
  assert.ok(await status.evaluate(el=>el.closest('.cw-ed-hd').scrollWidth<=el.closest('.cw-ed-hd').clientWidth+1));
  await edit('third');
  await save();
  await save();
  await edit('not yet saved');
  await open('b.js');
  await edit('other');
  await save();
  await Promise.race([second.promise,p.waitForTimeout(2000)]);
  assert.deepEqual(writes.map(w=>w.path),['a.js','b.js']);
  first.resolve();
  await p.waitForFunction(()=>!document.querySelector('[data-cw-close-tab]').disabled);
  assert.deepEqual(writes.map(w=>[w.path,w.content,w.expectedHash]),[
    ['a.js','first\r\nline','v0'],['b.js','other','v0'],['a.js','third','v1']
  ]);
  assert.equal(await ta.inputValue(),'other');
  await open();
  assert.equal(await ta.inputValue(),'not yet saved');
  assert.equal(await status.textContent(),'수정됨');
  assert.ok(await p.evaluate(()=>editor.hasUnsaved()));
  await save();
  await p.waitForFunction(()=>!editor.hasUnsaved());
  assert.deepEqual(writes.map(w=>w.expectedHash),['v0','v0','v1','v2']);
}).catch(e=>{console.error(e);process.exitCode=1});
