'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async()=>{
  let reads=0;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(u,req,res)=>{
    if(u.pathname!=='/api/term/stream')return false;
    if(req.method==='GET')reads++;
    res.end(JSON.stringify({ok:true,cursor:'1',cols:80,rows:24,data:'HTTP READY',reset:true}));
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const mode of ['stall','blocked']){
      const p=await browser.newPage();
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      const baseline=reads;
      await p.addInitScript(mode=>{
        const Native=WebSocket;
        window.count=0;
        window.WebSocket=class extends Native {
          constructor(url,...args) {
            if(!url.includes('/ws/term?'))return new Native(url,...args);
            window.count++;
            if(mode==='blocked')throw new Error('blocked');
            // Proxy accepted the upgrade but never returns data or a close acknowledgement.
            const channel={readyState:1,close(){},send(){}};
            setTimeout(()=>channel.onopen?.(),5);
            return channel;
          }
        };
        const timeout=setTimeout;
        window.setTimeout=(fn,ms,...args)=>timeout(fn,window.count && ms===10000 ? 450 :
          window.count && ms===3000 ? 200 : ms,...args);
      },mode);
      await p.goto(app.url+'/?open=t:2&tab=screen');
      await p.waitForFunction(()=>window.count>=2,null,{timeout:7000});
      await p.waitForTimeout(450);
      assert.ok(reads>=baseline+2);
      assert.equal(await p.locator('#termConnectionStatus').isVisible(),false);
      assert.deepEqual(errors,[]);
      await p.close();
    }
    console.log('PASS HTTP screen on stalled and blocked WebSocket, polling through upgrade');
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
