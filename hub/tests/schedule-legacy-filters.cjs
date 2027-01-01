'use strict';
const a=require('node:assert/strict');
module.exports=async({p,remote,initial,body,width,cards})=>{
  const en=process.env.ACH_LANG==='en';
  a.equal(await p.locator('html').getAttribute('lang'),en?'en':'ko');
  for(const [i,s] of initial.schedules.entries()){
    const row=body.items.find(it=>it.id===s.id);
    if(remote&&i!==3){
      a.equal(row.setupRequired,true);
      a.equal(row.nextRunAt,null);
    }else{
      a.equal(row.setupRequired,undefined);
      a.equal(row.nextRunAt,s.nextRunAt);
    }
  }
  const notes=p.locator('[data-sch-review-note]');
  a.equal(await notes.count(),4);
  if(remote){
    const message=en?'Review this schedule’s settings on the hub PC.':'허브 PC에서 이 예약의 설정을 확인하세요.';
    a.deepEqual(await notes.allInnerTexts(),Array(4).fill(message));
    a.doesNotMatch(await cards.allInnerTexts().then(rows=>rows.join(' ')),/private-/);
  }
  const cases={active:[3],paused:[4],failed:[0,1,2,4],all:[0,1,2,3,4]};
  for(const [filter,expected] of Object.entries(cases)){
    const button=p.locator('[data-sch-filt='+filter+']');
    a.equal(await button.locator('.seg-cnt').innerText(),String(expected.length));
    if(width===390)await button.tap();
    else await button.press('Enter');
    a.equal(await button.getAttribute('aria-pressed'),'true');
    const actual=await cards.locator('h3').allTextContents();
    a.deepEqual(actual.sort(),expected.map(i=>initial.schedules[i].name).sort());
    a.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
};
