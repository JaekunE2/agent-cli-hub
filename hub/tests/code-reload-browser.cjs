'use strict';
const assert=require('node:assert/strict');
require('./editor-fixture')(async({p,ta,open,edit,hooks,writes,hold})=>{
  await open();
  const gate=hold(),started=hold();
  hooks.file=async({send,key,body})=>{
    started.resolve();
    await gate.promise;
    return send({path:key,content:'external',abs:body.cwd+'\\'+key,hash:'next'});
  };
  await p.evaluate(()=>{window.reload=editor.openFile('a.js',0,true)});
  await started.promise;
  await edit('typed after refresh');
  gate.resolve();
  await p.evaluate(()=>window.reload);
  assert.equal(await ta.inputValue(),'typed after refresh');
  assert.equal(await p.evaluate(()=>editor.hasUnsaved()),true);
  assert.equal(writes.length,0);
  const reload=p.locator('[data-cw-reload]');
  await reload.click();
  await p.locator('.hub-confirm [value=cancel]').click();
  assert.equal(await ta.inputValue(),'typed after refresh');
  await reload.click();
  await p.locator('.hub-confirm [value=ok]').click();
  await p.waitForFunction(()=>!editor.hasUnsaved());
  assert.equal(await ta.inputValue(),'external');
}).catch(e=>{console.error(e);process.exitCode=1});
