'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
require('./phase-fixture.cjs')(dir=>require('../../scripts/native-history-data.cjs')(dir,true),async({open})=>{
  for(const width of [1280,390]){
    const p=await open(width,null,width===390);
    if(width===390)await p.click('#btnMenu');
    await p.locator('#side [data-key^="recent:"]').first().waitFor();
    const badge=p.locator('#side [data-side-slow]');
    let reason='';
    await p.route(url=>url.pathname==='/api/recent'&&url.searchParams.has('fresh'),async r=>{
      const native=await r.fetch(),json=await native.json();
      if(reason){
        await wait(575);
        json.timing={slowReason:reason,discoverMs:reason==='디스크 스캔'?550:10,previewMs:reason==='미리보기 파싱'?540:10,scanned:1};
      }
      await r.fulfill({json});
    });
    const refresh=()=>p.evaluate(async()=>{await refreshRecent(true);renderSide(false)});
    await refresh();
    await badge.waitFor({state:'detached'});
    const height=()=>p.locator('#side [data-side-sec="sess"] .ssec-hd').first().evaluate(el=>el.offsetHeight);
    const baseline=await height();
    for(const [stage,label] of [['디스크 스캔','스캔 550ms'],['미리보기 파싱','미리보기 540ms']]){
      reason=stage;
      await refresh();
      await badge.filter({hasText:label}).waitFor();
      a.ok((await badge.getAttribute('title')).includes(stage));
      a.equal(await height(),baseline);
      a.ok(await badge.evaluate(el=>{
        const side=el.closest('#sidebar').getBoundingClientRect();
        return el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=side.right&&el.closest('.ssec-hd').scrollWidth<=side.width+1;
      }));
    }
    reason='';
    await refresh();
    await badge.waitFor({state:'detached'});
    const text=await p.evaluate(()=>{
      let first=true;
      const now=performance.now.bind(performance);
      performance.now=()=>first?(first=false,now()-75):now();
      try{
        withTermSnapshot(()=>renderSideRows(document.querySelector('#side'),false));
        return document.querySelector('#side [data-side-slow]')?.textContent;
      }finally{delete performance.now}
    });
    a.match(text,/렌더 \d+ms/);
    await refresh();
    await badge.waitFor({state:'detached'});
    console.log('PASS normal, delayed scan/preview, render, refresh',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
