'use strict';
const a=require('node:assert/strict');
module.exports=async({p,view,config,consent,add,fit,link,query,en})=>{
  const results=p.locator('.drw-panel').filter({has:p.locator('[data-results]')});
  const stale=config.locator('[data-transcript-remove]');
  const detail=p.locator('[data-transcript-context]');
  const key=k=>p.keyboard.press(k);
  for(const external of [false,true]){
    await add('ok');
    const q=view.locator('form input[type=search]');
    await q.fill(query);
    await q.press('ArrowLeft');await q.press('Enter');
    const btn=results.locator('[data-memory-source="transcript"]');
    await btn.waitFor();
    if(en){
      const labels=await results.locator('h2,[role=status],summary,strong,button[data-memory-source]').allTextContents();
      a.doesNotMatch(labels.join(' '),/[가-힣]/);
      a.match(await btn.textContent(),/^Transcript · 2026-12-25/);
    }
    a.ok((await btn.textContent()).includes('00:02:12'));
    const pack=results.locator('[data-results] details summary');
    if(await pack.count())await pack.press('Enter');
    await fit();
    await btn.focus();
    a.ok(await btn.evaluate(e=>document.activeElement===e));
    const [r]=await Promise.all([
      p.waitForResponse(r=>new URL(r.url()).pathname==='/api/project-memory'
        &&r.request().method()==='POST'&&!!r.request().postDataJSON()?.sourceKey),
      key('Enter')
    ]);
    a.equal(r.status(),200);
    a.equal((await r.json()).source?.line,3);
    const target=detail.locator('mark[data-transcript-line="3"]');
    await target.waitFor();
    if(en)a.doesNotMatch(await detail.locator('button').textContent(),/[가-힣]/);
    a.ok((await target.textContent()).includes(query));
    a.equal(await detail.locator('mark').count(),1);
    a.ok((await detail.textContent()).includes('같은 시각의 다른 발언'));
    a.equal(/synthetic-caller|syntheticPrivateValue|example\.invalid|010-0000|미연결발언/.test(
      await p.locator('.drw-body').allTextContents().then(v=>v.join(' '))),false);
    await fit();
    await key('Tab');
    a.ok(await detail.evaluate(d=>d.closest('.drw-panel').contains(document.activeElement)
      &&document.activeElement.matches(':focus-visible')));
    if(external){
      const [{id}]=(await link('list')).links;
      await link('remove',{id});
    }else{
      await detail.locator('[data-transcript-remove]').press('Enter');
      await consent('ok');
    }
    await detail.waitFor({state:'detached',timeout:3500});
    await stale.waitFor({state:'detached',timeout:3500});
    if(en)a.doesNotMatch(await results.locator('[role=status]').textContent(),/[가-힣]/);
    a.deepEqual((await link('list')).links,[]);
    a.ok(!(await p.locator('.drw-body').allTextContents()).join(' ').includes(query));
    if(await results.count())await key('Escape');
    await results.waitFor({state:'detached'});
  }
};
