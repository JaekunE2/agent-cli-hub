'use strict';
const assert=require('node:assert/strict');
const {chromium,devices}=require('../hub/node_modules/playwright');
module.exports=async(get,key)=>{
  for(const url of ['/.token','/server.js','/data/ui-prefs.json','/public/index.html'])
    assert.equal((await get(url)).status,404);
  const root=await get('/');
  assert.equal(root.status,200);
  assert(!root.headers['set-cookie']);
  const html=root.body.toString();
  assert(!html.includes(key)&&!html.includes('HUB_FILE_HOST=true')&&!html.includes('window.HUB_LAYOUT='));
  assert(html.includes('window.HUB_RELAY=true'));
  const retry=await get('/?hubRetry=1');
  assert.equal(retry.status,200);
  const revision=retry.body.toString().match(/\/app\.js\?v=([0-9a-f]{16})"/)?.[1];
  assert(revision);
  const tags=[...html.matchAll(/(?:src|href)="(\/hub-bundle-[^"]+)"/g)].map(m=>m[1]);
  assert(tags.length>1&&tags.length<16&&tags.every(u=>u.endsWith(revision)));
  const asset=await get(tags[0]);
  assert(asset.headers.etag&&asset.body.length);
  assert.equal((await get(tags[0],{'If-None-Match':'W/'+asset.headers.etag})).status,304);
  const burst=Array.from({length:28},(_,i)=>get(i%2?'/api/overview':'/api/recent'));
  burst.push(get('/api/chat-progress',{},'POST','readonly',Buffer.from('{}').toString('base64')));
  const replies=await Promise.all(burst);
  assert.equal(replies.pop().status,403);
  assert.deepEqual(replies.map(r=>r.status),Array(28).fill(200));
  console.log('PASS 28 concurrent relay reads and independent write permissions');
  const deep=await get('/?open=t%3A2&tab=chat&t=private');
  assert(deep.body.toString().includes('?hubRetry=1&amp;open=t%3A2&amp;tab=chat"'));
  assert(!deep.body.toString().includes('t=private'));
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const tab=await browser.newPage({...devices['Pixel 5'],serviceWorkers:'block'});
    const errors=[],missing=[];
    tab.on('pageerror',e=>errors.push(e.message.slice(0,100)));
    let drop='',starts=0,attempts=0,retryKeys;
    await tab.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.hostname!=='example.test')return route.abort();
      const path=url.pathname.replace(/^\/h\/chb-ui-test/,'');
      if(path==='/'){
        starts++;
        if(url.searchParams.has('hubRetry')){
          retryKeys=[...url.searchParams.keys()];
          attempts++;
        }
        if(attempts>2)return route.abort();
      }
      if(drop==='partial'&&path==='/hub-bundle-1.js')return route.abort();
      if(drop==='all'&&path.endsWith('.js'))return route.abort();
      if(drop==='silent'&&path.endsWith('.js'))return route.fulfill({contentType:'text/javascript',body:''});
      const r=await get(path+url.search);
      if(r.status!==200&&!path.startsWith('/api/'))missing.push(path);
      await route.fulfill(r);
    });
    const entry='https://example.test/h/chb-ui-test/';
    await tab.addInitScript(()=>{
      const timeout=window.setTimeout.bind(window);
      window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===18000&&sessionStorage.mockTimeout?'1200':ms,...args);
    });
    for(const failure of ['','partial','all','silent']){
      if(failure==='silent')await tab.evaluate(()=>sessionStorage.mockTimeout='yes');
      drop=failure;starts=attempts=0;
      const initial=entry+(failure==='partial'?'?lang=ko&tab=chat&extra=discard':'');
      await tab.goto(initial,{timeout:25000,waitUntil:'commit'});
      if(drop==='all'||drop==='silent'){
        await tab.locator('.relay-start[role=alert]').waitFor({timeout:10000});
        assert.equal(starts,2);
        const retry=tab.getByRole('link',{name:'다시 연결',exact:true});
        await retry.waitFor({timeout:5000});
        if(failure==='silent'){
          assert((await tab.locator('.relay-start').innerText()).includes('늦어지고'));
          await tab.evaluate(()=>sessionStorage.removeItem('mockTimeout'));
        }
        drop='';
        await retry.click({timeout:5000});
      }
      await tab.waitForFunction(()=>document.querySelector('#view')?.childElementCount,null,{timeout:8000})
        .catch(()=>assert.fail(JSON.stringify({errors,missing})));
      await tab.waitForLoadState('load',{timeout:15000});
      assert.equal(starts,failure==='all'||failure==='silent'?3:failure?2:1);
      assert.equal(attempts,starts-1);
      if(failure==='partial')assert.deepEqual(retryKeys,['hubRetry','tab','lang']);
      assert.equal(new URL(tab.url()).searchParams.has('hubRetry'),false);
      assert.deepEqual(errors,[]);
      assert.deepEqual(missing,[]);
      assert(await tab.locator('.relay-start').isHidden());
      assert(await tab.evaluate(()=>window.HUB_RELAY&&window.LOCAL_TOKEN==='relay-session'));
    }
    console.log('Relay mobile UI, protected files, ETag, retry and '+tags.length+' bundles passed');
  }finally{await browser.close()}
};
