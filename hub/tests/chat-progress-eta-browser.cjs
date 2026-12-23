'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async()=>{
  const app=await require('./chat-progress-fixture.cjs')('ko');
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await browser.newPage({reducedMotion:'reduce'});
    await p.goto(app.url);
    await p.waitForFunction(()=>state.chatEventsOnline);
    await p.evaluate(()=>{
      const panel=document.createElement('section');
      panel.className='chat-progress-host';
      document.querySelector('#view').replaceChildren(panel);
      window.panel=panel;
      window.progressView=createProgressView(panel);
    });
    for(const width of [320,390,768,1366]){
      await p.setViewportSize({width,height:760});
      const result=await p.evaluate(()=>{
        const clock=Date.now;
        const start=+new Date(2026,11,23,23,55);
        const row={requestId:'mock',startedAt:start,status:'running',history:[]};
        const data={currentId:'mock',recent:[row],enabled:true,key:'mock'};
        const eta=panel.querySelector('.smart-eta');
        function report(min,percent,message){
          const at=start+min*60000;
          Date.now=()=>at;
          row.history.push({at,percent,message});
          Object.assign(row,{percent,message});
          progressView.paint(data,false);
          return eta.textContent;
        }
        try{
          row.agent='codex';
          Date.now=()=>start;
          progressView.paint(data,false);
          if(eta.textContent!=='예상 완료 · 첫 보고 대기') throw Error('Missing first-report status');
          data.recent.push({agent:'codex',status:'done',startedAt:start-240000,endedAt:start-60000});
          progressView.paint(data,false);
          const immediate=eta.textContent;
          const first=report(0,20,'[Build] 구현');
          const height=panel.getBoundingClientRect().height;
          row.activity={contextPct:47};
          progressView.tick();
          const context=panel.querySelector('.smart-context');
          const visible=context.offsetWidth>0 && context.textContent==='컨텍스트 47%' && panel.querySelector('.smart-log').hidden;
          const early=report(1.5,35,'[Build] 구현');
          const earlyFits=eta.offsetWidth>0 && panel.scrollWidth<=panel.clientWidth &&
            eta.getBoundingClientRect().right<=innerWidth && (innerWidth>500 || panel.getBoundingClientRect().height===height);
          const initial=report(3,50,'[Build] 구현');
          report(4,55,'[Test] 테스트 시작');
          const held=report(5,60,'[Test] 장시간 실행');
          const slower=report(6,65,'[Test] 검증 중');
          const a=panel.querySelector('button time').getBoundingClientRect();
          const b=eta.getBoundingClientRect();
          const fits=visible && earlyFits && (innerWidth>500 || panel.getBoundingClientRect().height===height) && b.width>0 && b.left>=a.right && b.right<=innerWidth &&
            Math.abs(b.y-a.y)<6 && panel.scrollWidth<=panel.clientWidth;
          Date.now=()=>start+8*60000;
          progressView.tick();
          const stale=eta.textContent;
          row.status='approval';
          progressView.paint(data,false);
          return [immediate,first,early,initial,held,slower,fits,stale,eta.textContent];
        }finally{Date.now=clock;}
      });
      assert.deepEqual(result,['예상 완료 23:56~내일 00:00','예상 완료 23:56~내일 00:00','예상 완료 23:59~내일 00:07','예상 완료 내일 00:03','예상 완료 00:03','예상 완료 00:07 (+4분)',true,'시각 재산정 중','']);
      console.log('PASS SMART ETA',width);
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
