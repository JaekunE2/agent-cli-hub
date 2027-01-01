'use strict';
const a=require('node:assert/strict'),{fit}=require('./w2-visual-common.cjs');
module.exports=async(p,width)=>{
  const bar=p.locator('[data-chat-me]');
  const toggle=async()=>{
    const btn=p.locator('[data-chat-settings]');
    if(await btn.isVisible())return btn.press('Enter');
    await p.locator('[data-chat-tools]').press('Enter');
    await p.locator('.more-menu .mm-item').filter({hasText:/실행 설정/}).press('Enter');
  };
  await toggle();
  await fit(bar);
  const effort=bar.locator('[data-chat-effort]');
  await effort.locator('option:not([value=""])').first().waitFor({state:'attached'});
  a.equal(await bar.locator('[data-chat-cancel]').count(),0);
  for(const text of await effort.locator('option:not([value=""])').allTextContents())a.doesNotMatch(text,/[가-힣]/);
  const rects=await bar.evaluate(el=>[...el.querySelectorAll('select,.chat-me-field>span,[data-chat-fast]')]
    .filter(n=>n.offsetHeight).map(n=>{
      const b=n.getBoundingClientRect();
      return {tag:n.tagName,l:b.left,t:b.top,r:b.right,b:b.bottom};
    }));
  const selects=rects.filter(r=>r.tag==='SELECT');
  a.equal(selects.length,3);
  for(const [i,b] of rects.entries())for(const x of rects.slice(i+1)){
    a.ok(b.r<=x.l+1||x.r<=b.l+1||b.b<=x.t+1||x.b<=b.t+1,JSON.stringify([b,x]));
  }
  const rows=new Set(selects.map(r=>Math.round(r.t))).size;
  if(width===1280)a.equal(rows,1);
  await effort.press('Escape');
  await bar.waitFor({state:'hidden'});
  await toggle();
  await bar.waitFor();
  await toggle();
  await bar.waitFor({state:'hidden'});
  console.log('PASS',width,'settings, no overlaps, combo rows',rows);
};
