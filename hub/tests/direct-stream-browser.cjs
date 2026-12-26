'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  let complete;
  const calls=[],errors=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    if(u.pathname==='/api/overview'){
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({terms:[{id:'2',agent:'codex',exited:null,startedAt:32,status:'idle'}],live:[],consoles:[]}));
      return true;
    }
    if(u.pathname!=='/api/transcript/sidechat')return false;
    let raw='';
    for await(const d of req)raw+=d;
    const body=JSON.parse(raw);calls.push(body);
    res.writeHead(200,{'content-type':'text/event-stream'});
    res.write('event: meta\ndata: {"jobId":"abc"}\n\nevent: delta\ndata: {"text":"첫 내용"}\n\n');
    complete=()=>!res.writableEnded&&res.end('event: done\ndata: {"ok":true,"reply":"최종 내용","mainReview":"queued"}\n\n');
    return true;
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [390,1200]){
      const p=await browser.newPage({viewport:{width,height:740}});
      p.setDefaultTimeout(6000);
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(app.url+'/?t=fixture&open=t:2&tab=chat');
      const input=p.locator('[data-chat-prompt]:visible').first();
      await input.fill('@agy 검토해줘');
      const check=p.locator('[data-main-review]');
      await check.waitFor();
      assert.equal(await check.isChecked(),true);
      if(width===390)await check.uncheck();
      await input.press('Enter');
      await p.locator('[data-direct-body]').filter({hasText:'첫 내용'}).waitFor();
      assert.equal(!!calls.at(-1).reviewWithMain,width!==390);
      complete();
      await p.locator('.msg-direct-a').filter({hasText:'최종 내용'}).waitFor();
      await p.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS direct SSE and main review choice on mobile and desktop');
  }finally{complete?.();await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
