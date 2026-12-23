'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
  const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,1280]) {
      const p=await b.newPage({viewport:{width,height:820}});
      p.setDefaultTimeout(20000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/smart/health?*',r=>r.fulfill({json:{ok:true,running:'1.0.7',restart:true}}));
      await p.goto(f.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        const v=document.querySelector('#view');
        v.innerHTML='<section class="chat-progress-host"><div class="smart-log"><div class="smart-picker"></div></div></section><div class="chat-scroll"><div id="chatMsgsHost"></div></div>';
        const log=v.querySelector('.smart-log');
        const messages=[
          {role:'user',text:'old',smartRequestId:'old'},
          {role:'assistant',text:'old',workResult:{files:[{path:'old'}],checks:[{command:'node --test',failed:false}]}},
          {role:'user',text:'new <script>',smartRequestId:'new'},
          {role:'assistant',text:'new',workResult:{files:[],checks:[{failed:true,command:'node --test'}]}}
        ];
        HubEvidence.capture(v.querySelector('#chatMsgsHost'),messages,'sid',new Map(),0,'',[]);
        HubEvidence.attach(log,{requestId:'new',history:[]});
      });
      const buttons=p.locator('[data-evidence] button');
      assert.equal(await buttons.count(),2);
      await buttons.last().click();
      await p.locator('[data-smart-report] [data-health]').filter({hasText:'서버 반영 필요'}).waitFor();
      const report=p.locator('[data-smart-report]');
      assert.match(await report.innerText(),/이전 통과 후 실패.*node --test/);
      assert.equal(await report.locator('script,[data-diff]').count(),0);
      assert.equal(await report.evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
      assert.deepEqual(errors,[]);
      console.log('PASS evidence',width);
    }
  } finally {await b.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
