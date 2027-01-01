'use strict';
const assert=require('node:assert/strict');
module.exports=async page=>{
  const q=s=>page.locator(s),toggle=q('.smart-switch[data-ready]:enabled');
  const positions=()=>q('.session-views button:visible').evaluateAll(buttons=>
    buttons.map(b=>[b.offsetLeft,b.offsetWidth]));
  await toggle.waitFor();
  await q('.msg.user .art-chip').waitFor();
  const chat=await positions();
  assert.ok(chat.length);
  await q('[data-session-views]').tap();
  await page.getByRole('menuitem',{name:'산출물',exact:true}).tap();
  const file=q('.acard').filter({hasText:'final & report.txt'});
  await file.waitFor();
  assert.deepEqual(await positions(),chat);
  const next=(await toggle.getAttribute('aria-checked'))!=='true';
  await toggle.tap();
  const changed=q('.smart-switch[aria-checked='+next+']:enabled');
  await changed.waitFor();
  await q('[data-art-select]').tap();
  await file.locator('[data-art-choose]').tap();
  await q('[data-art-ask]').tap();
  if(await q('[data-pv-close]').isVisible())await q('[data-pv-close]').tap();
  await q('.att-preview .att-chip-name').waitFor();
  await changed.waitFor();
  for(const s of ['.msg.user .msg-bubble','.chat-reply-in','[data-chat-prompt]']){
    assert.equal(await q(s).first().evaluate(el=>getComputedStyle(el).backgroundImage),'none');
  }
  for(const s of ['.att-preview .att-chip-name','.msg.user .art-chip']){
    await q(s).tap();
    await q('#avBody').getByText('sample reply').waitFor();
    await q('#avClose').tap();
  }
  await q('.att-chip-rm').tap();
  assert.equal(await q('.att-preview').count(),0);
  const buffer=await page.screenshot({clip:{x:0,y:0,width:4,height:4}});
  await q('.chat-comp-host .fpick').first().setInputFiles({name:'image.png',mimeType:'image/png',buffer});
  await q('.att-preview .att-thumb').tap();
  await page.waitForFunction(()=>document.querySelector('[data-chat-preview]')?.naturalWidth===4);
};
