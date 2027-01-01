'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

module.exports=async({port,cwd},width,failed,cancelled)=>{
  const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
  try{
    const touch=width===390,origin='http://127.0.0.1:'+port;
    const p=await browser.newPage({viewport:{width,height:850},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
    p.setDefaultTimeout(7500);
    const errors=[],requests=[];
    p.on('pageerror',e=>errors.push(e.name));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.type())});
    await p.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      if(u.origin!==origin)return r.abort();
      if(u.pathname.endsWith('/run')&&req.method()==='POST')requests.push(req.postDataJSON().retryRunId);
      return r.continue();
    });
    // This key belongs only to native-schedule-terminal's fresh temporary server.
    const key=fs.readFileSync(cwd+'/.token','utf8');
    await p.goto(origin+'/?t='+key,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>typeof booted!=='undefined'&&booted);
    await p.evaluate(()=>select({kind:'schedules'}));
    const row=p.locator('[data-flow] li.schedule-card').filter({has:p.getByRole('heading',{name:'summary',exact:true})});
    await row.locator('[data-schedule-action=history]').click();
    const runs=p.locator('.schedule-runs');
    await runs.locator('.sch-run-details summary').press('Enter');
    await runs.getByText('TARGET_MISSING',{exact:true}).waitFor();
    const retry=runs.locator('[data-retry-step]');
    a.equal(await retry.getAttribute('data-retry-step'),failed.id);
    await retry.press('Enter');
    await p.click('dialog.hub-confirm [value=cancel]');
    await p.locator('dialog.hub-confirm[open]').waitFor({state:'hidden'});
    cancelled();
    a.deepEqual(requests,[]);
    if(touch)await retry.tap();else await retry.click();
    const dialog=p.locator('dialog.hub-confirm[open]');
    a.ok(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth&&document.body.scrollWidth<=innerWidth));
    await dialog.locator('[value=ok]').press('Enter');
    await runs.getByText(/^(단계 재실행|Step retry)$/).waitFor();
    a.deepEqual(requests,[failed.id]);
    a.deepEqual(errors,[]);
  }finally{await browser.close()}
};
