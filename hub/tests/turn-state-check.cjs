'use strict';
const assert=require('node:assert/strict');

module.exports=async(p,t,cases)=>{
  const badge=p.locator('#termLiveBadge'), row=p.locator('#side [data-key="term:2"]');
  await row.waitFor();
  await p.evaluate(()=>{window.notices=[];notifyTerminal=(id,text)=>notices.push(text)});
  for(const [name,patch,[label,tag,group]] of cases){
    const output=name.endsWith('output')||name==='output only';
    const previous=output&&await row.elementHandle();
    Object.assign(t,patch);
    await p.evaluate(async()=>{await refreshOverview();await new Promise(requestAnimationFrame)});
    await p.waitForFunction(()=>!termPendingDone.has('2'));
    if(name==='SMART fallback')await p.waitForFunction(()=>terminalProgress.status(state.terms[0])==='busy');
    await row.waitFor();
    assert.equal((await badge.innerText()).trim(),label,name+' header');
    assert.deepEqual(await row.locator('.srow-tag').allInnerTexts(),[tag],name+' sidebar');
    const actual=await p.locator('#side [data-sfilt] b').evaluateAll(nodes=>nodes.map(b=>[
      b.parentNode.dataset.sfilt,Number(b.textContent)
    ]));
    assert.deepEqual(actual,[[group,1]],name+' counters');
    if(output){
      assert.ok(await previous.evaluate(e=>e.isConnected),name+' replaced row');
      await previous.dispose();
    }
    if(group!=='done')assert.ok(await p.evaluate(()=>!state.justDoneTerms.has('2')&&!state.unreadTerms.has('2')
      &&!notices.some(text=>text.includes('완료'))),name+' false completion');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
  }
};
