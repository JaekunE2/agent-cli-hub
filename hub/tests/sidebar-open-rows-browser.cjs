'use strict';
const a=require('node:assert/strict');
require('./sidebar-open-fixture.cjs')(async(p,width)=>{
  const list=p.locator('#side [data-side-sec="sess"] .srow[data-key^="term:"]');
  for(const filter of ['','live']){
    await p.mouse.move(0,0);
    await p.evaluate(async filter=>{groupBranches=true;state.recentFilter=filter;await refreshRecent(true);renderSide()},filter);
    await p.waitForTimeout(350);
    const stats=await list.evaluateAll(rows=>rows.map(el=>{
      const text=el.querySelector('.srow-t'),tag=el.querySelector('.srow-tag.branch');
      return {key:el.dataset.key,height:el.offsetHeight,left:text.getBoundingClientRect().left,
        nested:!!el.closest('[data-branch-family]'),clipped:text.scrollWidth>text.clientWidth,
        wrap:getComputedStyle(text).whiteSpace,tag:tag?.textContent.trim(),tagWrap:tag&&getComputedStyle(tag).whiteSpace};
    }));
    console.log(width,filter,JSON.stringify(stats));
    a.equal(stats.length,3);
    a.equal(new Set(stats.map(s=>s.height)).size,1);
    a.ok(stats.every(s=>Math.abs(s.left-stats[0].left)<1));
    a.ok(stats.every(s=>!s.nested&&s.wrap==='nowrap'));
    a.ok(stats.filter(s=>s.clipped).length>=2);
    a.ok(stats.filter(s=>s.tag?.includes('분기')&&s.tagWrap==='nowrap').length>=2);
    const first=list.first().locator('.srow-open');
    await first.hover();
    a.ok(await first.evaluate(el=>[el,el.closest('.srow'),el.querySelector('.srow-t')].every(e=>getComputedStyle(e).textDecorationLine==='none')));
    await first.focus();
    await p.keyboard.press('Tab');
    await p.keyboard.press('Shift+Tab');
    a.ok(await first.evaluate(el=>el.matches(':focus-visible')&&parseFloat(getComputedStyle(el).outlineWidth)>=1));
    a.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  }
  console.log('PASS flat session rows, long Korean titles, hover and keyboard focus',width);
}).catch(e=>{console.error(e);process.exitCode=1});
