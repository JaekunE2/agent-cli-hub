'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({p,field,act,el,blocks},formats)=>{
  const text=blocks.join('\n\n');
  await field.fill(text);
  await act(el('[data-note-save]'));
  const read=el('article.group-note-preview');
  await read.locator('table').waitFor();
  for(const selector of ['h2','h3','h4','ul li','ol li','blockquote','hr','table td','.wk-check','details',
    '[data-kind=카드] strong','[data-kind=단] div','[data-kind=안내]','math msup','figure img',
    'figure video[controls]','.wiki-link[data-page]','[data-kind=목차] button']){
    a.ok(await read.locator(selector).first().isVisible(),selector);
  }
  a.ok((await read.locator('pre').allTextContents()).some(t=>t.includes('"key"')));
  a.deepEqual(await read.locator('meter').evaluateAll(ms=>ms.map(m=>m.value)),[30,70]);
  await act(read.locator('summary').first());
  a.ok(await read.locator('details[open] div').isVisible());
  await act(read.locator('[data-kind=탭] button').last());
  a.equal(await read.locator('[data-kind=탭] p').innerText(),'다음 탭');
  // The deferred diagram bundle loads only on the first diagram in a fresh page.
  await read.locator('.mermaid-host svg').waitFor({timeout:30000});
  a.equal(await read.locator('[data-kind=연결] button').count(),4);
  a.ok(await read.locator('video').evaluate(async v=>{v.muted=true;await v.play();v.pause();return v.videoWidth>0}));
  for(const [,name,,bytes] of formats){
    const [d]=await Promise.all([p.waitForEvent('download'),act(read.locator('a[download="'+name+'"]'))]);
    a.equal(d.suggestedFilename(),name);
    a.equal(fs.readFileSync(await d.path()).equals(bytes),true,name);
  }
  await act(el('[data-note-mode]'));
  a.equal(await field.inputValue(),text);
};
