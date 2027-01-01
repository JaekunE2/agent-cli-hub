'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:1190,height:710}});
    p.setDefaultTimeout(5000);
    const calls=[];let title='정리 · 점검';
    await p.route('**/api/overview*',async r=>{
      const data=await (await r.fetch()).json();
      Object.assign(data.terms.find(t=>t.id==='1'),{sessionId:'sample',startedAt:123,customTitle:title,cwd:'D:/a · b',
        branch:{isBranch:true,parentTitle:'테스트 · 원본',childCount:2,atIndex:0}});
      return r.fulfill({json:{...data,favs:['term:1']}});
    });
    await p.route('**/api/chat-progress?*',r=>{
      const query=Object.fromEntries(new URL(r.request().url()).searchParams);
      calls.push(query);
      return r.fulfill({json:{available:true,key:query.sessionId,enabled:query.termId==='1',currentId:'now',
        recent:[{requestId:'now',percent:53,status:'running',message:'확인 중'}]}});
    });
    await p.goto(app.url+'/#home');
    await p.waitForFunction(()=>booted);
    const row=p.locator('#side [data-key="term:1"]').first();
    const tip=p.locator('.session-hint');
    const meter=tip.locator('[aria-valuenow="53"]');
    await row.locator('.srow-t').hover();
    await meter.waitFor();
    const lines=await tip.locator('dd').allTextContents();
    assert.ok(lines.includes('D:/a · b') && lines.includes('테스트 · 원본 (#1)'));
    const el=await tip.elementHandle();
    title='정리 · 완료';
    await p.evaluate(async()=>{
      await refreshOverview();
      ChatProgress.refresh({sessionId:'another'});
    });
    await row.locator('.srow-t').filter({hasText:title}).waitFor();
    const heading=tip.locator(':scope > strong');
    await heading.waitFor();
    const refreshed=await heading.innerText();
    assert.ok(await el.evaluate(node=>node.isConnected));
    assert.deepEqual(calls,[{termId:'1',startedAt:'123',sessionId:'sample'}]);
    const box=await tip.boundingBox();
    assert.ok(box.y>=0 && box.y+box.height<=710);
    await p.keyboard.press('Escape');
    await tip.waitFor({state:'detached'});
    await row.locator('.srow-open').focus();
    await meter.waitFor();
    assert.ok((await row.locator('.srow-open').getAttribute('aria-describedby')).includes('hubControlHint'));
    assert.equal(await heading.innerText(),title);
    assert.equal(refreshed,title,'hovered favorite tooltip after in-place row update');
    console.log('PASS favorite tooltip keeps its session across redraws and keyboard focus');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
