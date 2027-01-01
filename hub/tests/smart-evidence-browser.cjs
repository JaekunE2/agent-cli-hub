'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
  const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,390,1280]) {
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
          {role:'assistant',text:'new',workResult:{files:[],checks:[{failed:true,command:'node --test',failureNames:['<script>'],runMs:2000},
          {failed:true,command:'node --test',failureNames:['<script>'],runMs:3000},
          {failed:false,command:'node --test',passedNames:['<script>'],durationMs:1500}]}}
        ];
        HubEvidence.capture(v.querySelector('#chatMsgsHost'),messages,'sid',new Map(),0,'',[]);
        log.smartRecent=[{requestId:'old',usage:{tokens:20,usd:null},previousAttempts:[{}]}];
        HubEvidence.attach(log,{requestId:'new',history:[],usage:{tokens:50,usd:.1},previousAttempts:[{usage:{tokens:30,usd:.05}}]});
      });
      const buttons=p.locator('[data-evidence] button');
      assert.equal(await buttons.count(),2);
      await buttons.last().click();
      await p.locator('[data-smart-report] [data-warnings]').filter({hasText:'서버 반영 필요'}).waitFor();
      const report=p.locator('[data-smart-report]');
      assert.match(await report.innerText(),/이전 통과 후 실패.*node --test/);
      assert.match(await report.innerText(),/2회 연속 실패 · <script>/);
      assert.match(await report.innerText(),/다시 통과 · <script>/);
      assert.match(await report.innerText(),/직전 실행 대비 .* 증가/);
      assert.equal(await report.getByText(/직전 실행 대비/).count(),1);
      const usage=await report.locator('[data-smart-usage]').textContent();
      assert.match(usage,/집계 2\/2회 · 80 토큰 · 추정 \$0\.1500/);
      assert.match(usage,/집계 1\/2회 · 20 토큰 · 비용 미확인/);
      assert.match(usage,/이전 시도 1 · 실패 · 사용량 미수신/);
      assert.equal(await report.locator('script,[data-diff]').count(),0);
      assert.equal(await report.evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
      assert.deepEqual(errors,[]);
      console.log('PASS evidence',width);
    }
  } finally {await b.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
