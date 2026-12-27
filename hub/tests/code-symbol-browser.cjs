'use strict';
const assert=require('node:assert/strict');
require('./code-nav-fixture')(async({p,ta,width,calls,files,fits})=>{
  const value=files['main.js']+'\nanswer(4);';
  await ta.fill(value);
  const edits=await ta.evaluate(el=>{
    const observer=new MutationObserver(()=>{});
    for(const q of ['.cw-tabs','.cw-gutter'])observer.observe(document.querySelector(q),{subtree:true,childList:true});
    for(let i=0;i<30;i++){
      el.value=el.value.slice(0,-1)+(i%2?';':' ');
      el.dispatchEvent(new Event('input',{bubbles:true}));
    }
    const n=observer.takeRecords().length;
    observer.disconnect();
    el.focus();
    el.setSelectionRange(17,17);
    return n;
  });
  assert.equal(edits,0);
  const open=async kind=>{
    if(width<500){
      await p.click('[data-cw-nav-btn]');
      assert.ok(await fits());
      await p.click('[data-cw-symbol='+kind+']');
    }else await ta.press(kind==='references'?'Shift+F12':'F12');
    await p.locator('[data-cw-hit-file]').first().waitFor();
  };
  await open('definition');
  const hits=p.locator('[data-cw-hit-file]');
  assert.deepEqual(await hits.evaluateAll(rows=>rows.map(x=>x.dataset.cwHitFile)),['lib.js']);
  await hits.first().click();
  await p.locator('[data-cw-path]').filter({hasText:'lib.js'}).waitFor();
  assert.equal(await ta.inputValue(),files['lib.js']);
  assert.equal(await ta.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),'export function answer(x){ return x; }');
  assert.ok(await fits());
  if(width<500)await p.click('[data-cw-back]');
  else await ta.press('Alt+ArrowLeft');
  assert.equal(await ta.inputValue(),value);
  assert.equal(await ta.evaluate(el=>el.selectionStart),17);
  await open('references');
  assert.deepEqual(await hits.evaluateAll(rows=>rows.map(x=>x.dataset.cwHitLine)),['2','4','2']);
  assert.deepEqual(calls.filter(x=>x.api==='search').map(x=>x.q),['answer','answer']);
  assert.equal(calls.filter(x=>x.api==='file').length,2);
  const found=await p.evaluate(()=>{
    const rows=['func (s *Server) answer() int {','function*answer() {','async answer<T>(v:T): Promise<T> {',
      'const answerLong=0','// function answer(){}','return answer(value);'].map((text,i)=>({text,i}));
    return HUB_EDITOR_TOOLS.symbolHits(rows,'answer',true).map(x=>x.i);
  });
  assert.deepEqual(found,[0,1,2]);
}).catch(e=>{console.error(e);process.exitCode=1});
