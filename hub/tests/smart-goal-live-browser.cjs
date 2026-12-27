'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
  const app=await require('./chat-progress-fixture.cjs')('ko');
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({reducedMotion:'reduce'});
    await p.goto(app.url);
    await p.waitForFunction(()=>state.chatEventsOnline);
    for(const width of [320,390,1280]){
      await p.setViewportSize({width,height:740});
      const result=await p.evaluate(()=>{
        const host=document.createElement('section');
        host.className='chat-progress-host';
        document.querySelector('#view').replaceChildren(host);
        const now=Date.now, start=+new Date(2026,11,26,15,0);
        let at=start+120000;
        Date.now=()=>at;
        try{
          const view=createProgressView(host,()=>({lastOutputAt:at}));
          const row={requestId:'x',channel:'goal',status:'running',startedAt:start,history:[],
            tools:5,bins:[{minute:0,count:1},{minute:1,count:4}],message:'목표 작업'};
          const paint=()=>view.paint({enabled:true,currentId:'x',recent:[{...row}],key:'key'},false);
          const read=sel=>host.querySelector(sel).textContent;
          paint();
          const meter=host.querySelector('.smart-meter');
          const chart=host.querySelector('.smart-tool-chart');
          const bars=[...chart.querySelectorAll('i span')].map(n=>n.getBoundingClientRect().height);
          const idle=meter.hasAttribute('aria-valuenow');
          host.querySelector('button').click();
          const steps=read('.smart-steps');
          if(!steps.includes('목표 작업 시작') || !steps.includes('도구 4회 호출'))throw Error('Empty goal activity');
          host.querySelector('button').click();
          row.steps={at,done:1,total:4};paint();
          const initial=[read('.smart-value'),meter.getAttribute('aria-valuenow'),read('.smart-eta')];
          at+=180000;row.steps={at,done:2,total:4};paint();
          const step=meter.getAttribute('aria-valuenow');
          const prior=read('.smart-eta');
          at+=120000;view.tick();
          if(read('.smart-eta')!==prior)throw Error('Forecast changed before the deadline');
          at+=480000;view.tick();
          const late=read('.smart-eta');
          const fits=host.scrollWidth<=host.clientWidth+1;
          row.percent=80;paint();
          if(chart.hidden || meter.getAttribute('role')!=='progressbar' || meter.getAttribute('aria-valuenow')!=='80')
            throw Error('Tool activity must not displace progress');
          return {bars,idle,initial,step,prior,late,fits,value:read('.smart-value')};
        }finally{Date.now=now;}
      });
      assert.ok(result.bars[1]>result.bars[0]&&result.bars[0]>0&&!result.idle);
      assert.deepEqual(result.initial,['계획 1/4 · 25%','25','예상 완료 15:05~15:11']);
      assert.equal(result.step,'50');
      assert.notEqual(result.prior,result.late);
      assert.match(result.late,/예상 완료/);
      assert.ok(result.fits);
      assert.equal(result.value,'AI 추정 80%');
      console.log('PASS',width,result.prior,result.late);
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
