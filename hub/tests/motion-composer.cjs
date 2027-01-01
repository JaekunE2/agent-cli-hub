'use strict';
const assert=require('node:assert/strict');

// Only browser-fixture's synthetic terminal accepts completed submissions.
module.exports=async(p,fx)=>{
  const sent=[];
  const match=r=>new URL(r.url()).pathname==='/api/term/send';
  const record=r=>{if(match(r))sent.push(r.postDataJSON())};
  p.on('request',record);
  await p.evaluate(()=>select({kind:'term',id:'2'},'chat'));
  const input=p.locator('[data-chat-prompt]:visible').first();
  const send=p.locator('.chat-reply-in button.primary:visible').first();
  const text='한글 12% / git diff';
  await input.fill(text);
  await input.evaluate(el=>{
    const fire=type=>el.dispatchEvent(new CompositionEvent(type,{bubbles:true}));
    fire('compositionstart');
    el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true}));
  });
  await p.waitForTimeout(210);
  assert.equal(await input.inputValue(),text);
  assert.equal(sent.length,0);
  assert.equal(await p.locator('.ax-scan,.chat-send-wave').count(),0);
  assert(await input.evaluate(el=>el.parentElement.scrollWidth<=el.parentElement.clientWidth));
  if(fx){
    const wave=p.locator(fx);
    for(const method of ['ime','key','button']){
      const draft=method==='ime'?text:'한글 전송 '+method;
      if(method!=='ime')await input.fill(draft);
      if(method==='ime')await input.evaluate(el=>{
        el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:el.value}));
        el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',cancelable:true}));
      });
      else if(method==='key')await input.press('Enter');
      else if(p.viewportSize().width<500)await send.tap();
      else await send.click();
      await wave.waitFor();
      assert.equal(await wave.count(),1);
      assert(await wave.evaluate(e=>e.ariaHidden==='true'&&getComputedStyle(e).pointerEvents==='none'));
      assert.equal(await input.inputValue(),'');
      await wave.waitFor({state:'detached'});
      assert.equal(sent.at(-1)?.text,draft);
    }
    assert.equal(sent.length,3);
    assert.ok(sent.every(row=>row.submit&&String(row.id)==='2'));
  }else{
    await input.blur();
    await input.dispatchEvent('compositionend');
    await p.waitForTimeout(120);
    assert.equal(sent.length,0);
    assert.equal(await input.inputValue(),text);
  }
  p.off('request',record);
};
