const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./browser-fixture');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const page=await browser.newPage({viewport:{width:320,height:720}});
    await page.goto(app.url);
    await page.waitForFunction(()=>booted);
    const result=await page.evaluate(()=>{
      const pane=document.querySelector('#view');
      pane.innerHTML='<section class="chat-progress-host"></section><div data-prompt-card><button>선택</button></div>';
      const host=pane.firstChild;
      const at=Date.now(), start=at-540000;
      const view=createProgressView(host,()=>({lastOutputAt:at-2000}));
      const history=[20,35,50].map((percent,i)=>({at:start+i*90000,percent,message:'[Build] 준비'}));
      const row={requestId:'id',startedAt:start,status:'running',history,percent:50,
        activity:{contextPct:50,testing:1,plan:{done:2,total:3}}};
      const paint=()=>view.paint({currentId:'id',enabled:true,key:'demo',recent:[row]},false);
      paint();
      host.querySelector('button').click();
      const info=host.querySelector('.smart-activity').innerText;
      paint();
      row.status='approval';
      row.waitingSince=at-61000;
      paint();
      host.querySelector('[data-smart-review]').click();
      const review=document.activeElement.innerText;
      const wait=host.querySelector('time').textContent;
      row.status='done';
      row.usage={tokens:130,usd:0.000302};
      row.endedAt=at;
      row.history.push({at,percent:100,message:'[Summary] 완료'});
      row.percent=100;
      paint();
      const report=smartSummary(row,{files:[{path:'a',added:4,removed:1}],checks:[{failed:true,regression:true}]},[]);
      return {info,wait,report,review};
    });
    assert.match(result.info,/계획 2\/3.*검증 명령 1개.*컨텍스트 약 50%/);
    assert.match(result.wait,/01:0\d 대기/);
    assert.ok(result.report.includes('API 환산 추정 $0.0003'));
    assert.equal(result.review,'선택');
    assert.match(result.report,/예상보다 1분 0초 늦음.*누적 \+4 −1.*회귀 1/);
  } finally {await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
