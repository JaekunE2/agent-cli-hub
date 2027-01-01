'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  const list=p.locator('[data-home-scroll="recent"]');
  const schedules=p.locator('[data-home-scroll="schedules"]');
  a.equal(await list.locator('[data-hrecent]').count(),50);
  await schedules.getByText('보류 중',{exact:true}).waitFor();
  const heights=async()=>p.locator('[data-home-scroll]').evaluateAll(els=>els.map(el=>el.clientHeight));
  const full=await heights();
  a.equal(full.length,2);
  a.equal(full[0],full[1]);
  for(const container of [list,schedules]){
    const result=await container.evaluate(el=>({
      heights:[...new Set([...el.querySelectorAll('.m-row')].map(r=>r.offsetHeight))],
      overflow:el.scrollHeight>el.clientHeight,
      width:el.scrollWidth<=el.clientWidth,
      pass:getComputedStyle(el).overscrollBehaviorY
    }));
    a.equal(result.heights.length,1,JSON.stringify(result));
    a.ok(result.width&&result.overflow&&result.pass==='auto');
  }
  await list.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  const wheel=async()=>{
    const {x,y,width,height}=await list.boundingBox();
    await p.mouse.move(x+width/2,y+height/2);
    await p.mouse.wheel(0,-100);
  };
  await list.evaluate(el=>el.scrollTop=400);
  await p.evaluate(()=>draw(49));
  a.equal(await list.evaluate(el=>el.scrollTop),400);
  await wheel();
  await p.waitForFunction(()=>document.querySelector('[data-home-scroll="recent"]').scrollTop<400);
  for(const n of [50,1,0]){
    await p.evaluate(n=>draw(n),n);
    a.deepEqual(await heights(),full);
    const before=await list.evaluate(el=>{
      el.scrollTop=0;
      const view=document.querySelector('#view');
      el.scrollIntoView({block:'start',behavior:'instant'});
      return view.scrollTop;
    });
    a.ok(before>0);
    await wheel();
    await p.waitForFunction(top=>document.querySelector('#view').scrollTop<top,before);
  }
  await p.evaluate(()=>draw(50));
};
