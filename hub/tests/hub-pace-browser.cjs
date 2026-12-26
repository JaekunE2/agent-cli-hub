'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:320,height:750}});
    await page.addInitScript(()=>window.HUB_RELAY=true);
    await page.goto(app.url);
    await page.waitForFunction(()=>booted);
    const stats=await page.evaluate(()=>{
      const p=hubReadPace;
      const clock=Date.now;
      let now=clock();
      Date.now=()=>now;
      try{
        for(let i=0;i<5000;i++){p.observe(20);p.echo(i);}
        const steady=p.diagnosis().measurements;
        for(let i=0;i<3;i++)p.observe(1250);
        const slow=p.diagnosis().label;
        const pace=p.delay(2000);
        p.connection(false);
        now+=1500;
        p.connection(true);
        const recovered=p.delay(2000);
        const report=p.diagnosis();
        for(let i=0;i<3;i++)p.observe(2000);
        now+=31000;
        p.observe(15);
        return {steady,slow,pace,recovered,report,after:p.diagnosis(),normal:p.delay(2000)};
      }finally{Date.now=clock}
    });
    assert.match(stats.steady[0],/전송 표시 64건 .*P95 4996 ms/);
    assert.match(stats.steady[1],/원격 조회 64건 .*P95 20 ms/);
    assert.match(stats.slow,/허브 응답 지연/);
    assert.ok(stats.pace>2000);
    assert.equal(stats.recovered,2000);
    assert.match(stats.report.detail,/허브 복구 1500 ms/);
    assert.equal(stats.normal,2000);
    assert.deepEqual(stats.after.measurements,['원격 조회 1건 · 중앙값 15 ms · 최대 15 ms']);
    console.log('PASS bounded samples, slow streak and new connection');
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
