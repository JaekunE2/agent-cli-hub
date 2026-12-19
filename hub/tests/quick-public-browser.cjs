'use strict';
// Explicit opt-in only. Never publish the real Hub or its credentials.
if(!process.argv.includes('--public-test'))process.exit(0);
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {WebSocketServer}=require('ws');
const {setTimeout:wait}=require('node:timers/promises');
const {isGuest}=require('../quick-gate');
const server=require('node:http').createServer((req,res)=>{
  if(!isGuest(req))return res.writeHead(403).end();
  if(req.url==='/api/overview')return res.end('fixture-ok');
  res.writeHead(200,{'content-type':'text/html'});
  res.end('<main>Hub test</main>');
});
const ws=new WebSocketServer({server});
ws.on('connection',client=>client.on('message',data=>client.send(String(data))));
const tunnel=require('../quick-tunnel')(server);
(async()=>{
  let browser;
  try{
    tunnel.start(0);
    let last;
    const since=Date.now();
    while(tunnel.status().state==='starting'){
      const {retryAt,checking}=tunnel.status();
      const report=checking||(retryAt?'429 waiting':'provisioning');
      if(last!==report)console.log(Math.round((Date.now()-since)/1000),report);
      last=report;
      if(Date.now()-since>900000)throw Error('timeout');
      await wait(1000);
    }
    const {url,code}=tunnel.status();
    assert.ok(url&&code);
    console.log('Public login probe OK',Math.round((Date.now()-since)/1000));
    browser=await chromium.launch({args:['--disable-gpu']});
    const page=await browser.newPage({viewport:{width:390,height:800}});
    page.on('response',r=>console.log(r.request().method(),r.status(),r.headers()['content-type']));
    page.on('requestfailed',r=>console.log('Network',r.failure()?.errorText));
    page.on('console',m=>{if(m.text().includes('Content Security Policy'))console.log('CSP error')});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    console.log('Form',await page.locator('input[name=code]').count());
    await page.fill('input[name=code]',code);
    console.log('Submitting');
    await page.click('button');
    await page.getByText('Hub test').waitFor();
    console.log('Browser login OK');
    assert.equal(await page.evaluate(()=>fetch('/api/overview').then(r=>r.text())),'fixture-ok');
    console.log('Authenticated HTTP OK');
    const reply=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const socket=new WebSocket('wss://'+location.host+'/ws/term');
      socket.onopen=()=>socket.send('echo-test');
      socket.onmessage=e=>{socket.close();resolve(e.data)};
      socket.onerror=reject;
      setTimeout(reject,15000);
    }));
    assert.equal(reply,'echo-test');
    console.log('WebSocket round trip OK');
  }finally{
    tunnel.stop();
    ws.close();
    await browser?.close();
  }
})().catch(e=>{console.error('Public test failed',e?.name);process.exitCode=1});
