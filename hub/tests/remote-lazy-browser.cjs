'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./side-hub-process.cjs')();
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const initial=await app.boot();
    const p=await browser.newPage({viewport:{width:390,height:750}});
    p.setDefaultTimeout(8000);
    const errors=[],requests=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>requests.push(new URL(r.url())));
    await p.goto(app.url+'/#home');
    await p.waitForFunction(()=>booted && state.sel.kind==='home');
    const hits=name=>requests.filter(u=>u.pathname==='/'+name+'.js');
    assert.equal(hits('vault').length,0);
    assert.equal(hits('git-review-ui').length,0);
    await p.route('**/vault.js?*',route=>route.abort(),{times:1});
    await p.evaluate(()=>select({kind:'vault'}));
    await p.getByRole('button',{name:/다시 시도/}).waitFor();
    await p.evaluate(()=>{
      document.querySelector('#view button').click();
      select({kind:'home'});
    });
    await p.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('vault.js')));
    assert.equal(await p.evaluate(()=>state.sel.kind),'home');
    await p.evaluate(()=>select({kind:'vault'}));
    await p.waitForFunction(()=>document.querySelector('#view').textContent.trim().length>10);
    assert.equal(hits('vault').length,2);
    assert.equal(hits('vault')[0].searchParams.get('v'),initial.uiRevision);
    await p.evaluate(async()=>{
      const host=document.createElement('div');
      document.body.append(host);
      await window.mountGitReviewPanel(host,{cwd:'.'});
    });
    assert.equal(hits('git-review-ui').length,1);
    assert.deepEqual(errors,[]);
    const js=await p.evaluate(()=>performance.getEntriesByType('resource').find(e=>e.name.includes('hub-bundle.js')).decodedBodySize);
    console.log('PASS production lazy views, cold JS bytes',js);
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
