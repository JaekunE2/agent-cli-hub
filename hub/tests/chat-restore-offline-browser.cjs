'use strict';
const assert=require('node:assert/strict');
const verify=require('./chat-reading-fixture');
async function check(expanded){
  await verify(async({p,rows,feed,box,leave,evict,add,here,latest,refresh})=>{
    await leave();
    if(!expanded)await evict();
    add(expanded?200:2500);
    await here();
    if(expanded)await feed.locator('[data-load-older]').evaluate(el=>el.click());
    const row=feed.locator('[data-gi="'+(expanded?40:181)+'"]');
    const offset=()=>row.evaluate(el=>el.getBoundingClientRect().top-el.closest('.chat-scroll').getBoundingClientRect().top);
    await row.evaluate(el=>el.scrollIntoView({block:'start'}));
    await latest.waitFor();
    const top=await offset();
    await box.fill('아직 보내지 않은 초안');
    await leave();
    await p.context().setOffline(true);
    await here();
    assert.ok(Math.abs(await offset()-top)<2);
    assert.equal(await box.inputValue(),'아직 보내지 않은 초안');
    // Tool groups collapse several source messages into one disclosure.
    const range=await feed.locator('[data-gi]').evaluateAll(els=>[els[0].dataset.gi,els.at(-1).dataset.gi]);
    assert.deepEqual(range,expanded?['0','79']:['141','220']);
    await latest.click();
    await feed.locator('[data-gi="'+(rows.length-1)+'"]').waitFor();
    await p.context().setOffline(false);
    add(1);
    await refresh();
    await feed.locator('[data-gi="'+(rows.length-1)+'"]').waitFor();
    assert.equal(await box.inputValue(),'아직 보내지 않은 초안');
    await leave();
    assert.ok(await p.evaluate(()=>{
      const id=state.terms.find(t=>t.id==='2').sessionId;
      forgetTranscript(id);
      return [...chatTranscriptCache.keys()].every(k=>!k.startsWith(id+':'));
    }));
    console.log('PASS offline reading and scoped eviction',expanded?'expanded':'detached');
  });
}
check(false).then(()=>check(true)).catch(e=>{console.error(e);process.exitCode=1});
