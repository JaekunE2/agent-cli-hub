'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const items=[],errors=[];
  let offline=true;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const send=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return true;};
    if(url.pathname==='/api/dots/relay/status')return send({offline,connection:{at:Date.now()}});
    if(url.pathname==='/api/plugins/pickle')return send({items,listening:true,sessions:{mode:'off',reqs:[]}});
    if(url.pathname==='/api/plugins/pickle/add'){
      let body=''; for await(const part of req)body+=part;
      const {text,by}=JSON.parse(body);
      const item={id:'P'+(items.length+1),title:'test',status:'open',createdAt:new Date().toISOString(),messages:[],text,by};
      items.push(item);
      return send({ok:true,item});
    }
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    const page=await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*',r=>new URL(r.request().url()).origin===app.url?r.continue():r.abort());
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    page.setDefaultTimeout(4000);
    page.on('pageerror',err=>{console.error(err.message);errors.push(err.message);});
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
    await page.goto(app.url+'/?t=fixture');
    await page.waitForFunction(()=>booted);
    await page.addScriptTag({path:require.resolve('../plugins/pickle/ui.js')});
    await page.click('#pkFloat .pkf-fab');
    const floating=page.locator('#pkFloat textarea');
    await floating.fill('@dots test');
    await floating.press('Enter');
    await page.getByText(/전송하지 않았습니다.*Dot 정보/).first().waitFor();
    assert.equal(await floating.inputValue(),'@dots test');
    assert.equal(items.length,0);
    await page.click('#pkFloat [data-close]');
    await page.evaluate(()=>viewPickle());
    await page.fill('#pkText','@dots test');
    await Promise.all([
      page.waitForRequest(app.url+'/api/dots/relay/status'),
      page.press('#pkText','Enter'),
    ]);
    await page.waitForSelector('#pkSend:enabled');
    assert.equal(await page.inputValue('#pkText'),'@dots test');
    assert.equal(items.length,0);
    offline=false;
    await page.evaluate(()=>{
      const box=document.getElementById('pkText');
      for(let i=0;i<2;i++)box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
    });
    await page.waitForFunction(()=>document.querySelector('#pkText')?.value==='');
    assert.equal(items.length,1);
    assert.equal(items[0].text,'@dots test');
    assert.equal(items[0].by,'web');
    await page.getByText(/P1 피클 등록 완료 · Dots 전달 대기/).first().waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS Pickle full and floating chat, draft retained, double Enter');
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
