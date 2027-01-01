'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,782,1366]){
      const p=await b.newPage({viewport:{width,height:840}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(7000);
      await p.goto(app.url+'/#calendar');
      await p.waitForSelector('.cgrid');
      await p.evaluate(()=>{
        applyTheme('matrix');
        const date='2026-12-31';
        CAL.month=new Date(2026,11,1);
        CAL.day=date;
        CAL.data={items:['a','b','c','d'].map(id=>({
          id,kind:'event',title:id,date:id==='a'?'2026-12-25':date,endDate:id==='a'?'2027-01-02':date
        }))};
        paintCalendar();
      });
      const more=p.locator('.cday.selected .cmore');
      assert.equal(await more.getAttribute('data-count'),'4');
      assert.match(await more.getAttribute('aria-label'),/4건/);
      assert.ok(await p.evaluate(()=>{
        const rects=sel=>[...document.querySelectorAll(sel)].filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect());
        const cells=rects('.cal-date .cal-holiday-name,.cnum,.cmore,button.cchip,.cw-dots');
        return rects('.cw-band').every(r=>cells.every(c=>
          r.left>=c.right||r.right<=c.left||r.bottom<=c.top||r.top>=c.bottom));
      }), 'calendar overlap at '+width);
      await more.click();
      assert.equal(await p.locator('.drw-body .crow').count(),4);
      assert.match(await p.locator('.drw-body').textContent(),/12-25 – 01-02/);
      await p.locator('[data-drw-close]').click();
      await p.locator('.selected [data-cal-day]').focus();
      for(const [key,ds] of [['ArrowRight','2027-01-01'],['ArrowUp','2026-12-25'],['ArrowDown','2027-01-01'],['ArrowLeft','2026-12-31']]){
        await p.keyboard.press(key);
        assert.equal(await p.evaluate(()=>document.activeElement.dataset.calDay),ds);
      }
      await p.evaluate(()=>select({kind:'usage'}));
      await p.waitForSelector('.usage-page');
      const out=await p.evaluate(()=>{
        const make=opts=>{
          const el=document.createElement('div');
          el.innerHTML=usageRingGaugeHTML({title:'테스트',...opts});
          return [el.querySelectorAll('.ax-dial').length,el.querySelector('strong').innerText,
            ...Array.from(el.querySelectorAll('.uring-sub'),e=>e.textContent)];
        };
        return [make({innerUsed:24}),make({outerUsed:100,innerUsed:0}),
          make({outerUsed:89,innerUsed:90}),make({outerUsed:90,innerUsed:100}),make({statusText:'조회 실패'})];
      });
      assert.deepEqual(out,[
        [1,'76%','주간 정보 없음'],[2,'0%','주간 0% · 소진','5시간 100%'],
        [2,'11%','주간 11%','5시간 10% · 부족'],[2,'10%','주간 10% · 부족','5시간 0% · 소진'],
        [0,'—','조회 실패']]);
      assert.deepEqual(errors,[]);
      console.log('PASS Matrix calendar and usage',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
