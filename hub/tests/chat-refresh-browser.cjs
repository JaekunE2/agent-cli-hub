'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async()=>{
  const term={id:'77',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000077',title:'fixture',
    agent:'codex',status:'idle',exited:null,cols:90,rows:30};
  let reads=0,burst=false;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const json=v=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));return true;};
    if(url.pathname==='/api/overview')return json({terms:[term],live:[],consoles:[]});
    if(url.pathname==='/api/term/read')return json({...term,ok:true,lines:['ready']});
    if(url.pathname!=='/api/transcript')return false;
    const n=burst?++reads:0;
    if(burst)await new Promise(resolve=>setTimeout(resolve,40));
    return json({messages:[{role:'user',text:'message '+n,ts:'2026-01-01T00:00:00Z'}],rev:n+1,base:0,size:1,total:1});
  });
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage();
    await page.goto(app.url+'/?t=fixture&open=t:77&tab=chat');
    await page.locator('.msg.user').waitFor();
    await page.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    burst=true;
    const ms=await page.evaluate(async()=>{
      const start=performance.now(),el=document.querySelector('.chat-scroll');
      await Promise.all(Array.from({length:20},()=>el._triggerPoll()));
      return Math.round(performance.now()-start);
    });
    console.log({reads,ms});
    assert.equal(reads,2);
    assert.match(await page.locator('.msg.user').innerText(),/message 2/);
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
