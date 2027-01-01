'use strict';
module.exports=async({a,p,q,fit,items},width)=>{
  const summary=q('#waveDetails summary'),waves=q('#waveStrip .wave-card');
  const visible=()=>waves.first().isVisible();
  a.equal(await visible(),width>760);
  if(!await visible())await summary.press('Enter');
  const names=[...new Set(items.filter(x=>x.wave!=='TBD').map(x=>x.wave))].sort();
  a.equal(await waves.count(),names.length);
  for(const [i,wave] of names.entries()){
    const rows=items.filter(x=>x.wave===wave);
    const pass=rows.filter(x=>x.status==='verified_pass').length;
    const title=await waves.nth(i).locator('.wt').innerText();
    a.ok(title.includes(wave)&&title.includes(pass+'/'+rows.length));
  }
  await fit();
  await summary.press('Space');
  a.ok(!await visible());
  const status=q('#fStatus'),deferred=q('#fIncludeDeferred');
  const waiting=await p.evaluate(()=>WORKPLAN_STATE.items
    .filter(x=>x.approvalRequired&&x.status==='in_progress').map(x=>x.id));
  await status.selectOption('approval');
  a.deepEqual(await q('#itemList article').evaluateAll(rows=>rows.map(e=>+e.dataset.id)),waiting);
  a.equal(await q('.approval-reason').count(),waiting.length);
  for (const id of waiting) {
    const article=q('article[data-id="'+id+'"]');
    a.ok((await article.locator('.item-title-row').innerText()).includes('동의 대기'));
    await article.locator('[data-toggle]').press('Enter');
    a.ok((await article.innerText()).includes('최근 확인 기록'));
    await fit();
    await article.locator('[data-toggle]').press('Enter');
  }
  await deferred.uncheck();
  await status.selectOption('deferred');
  a.equal(await q('#itemList article').count(),items.filter(x=>x.status==='deferred').length);
  a.ok(await deferred.isChecked());
  await status.selectOption('all');
  a.equal(await q('#itemList article').count(),items.length);
};
