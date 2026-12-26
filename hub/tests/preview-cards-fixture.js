'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
module.exports=async function testCards(run,width=390,n=40,upgrade){
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},undefined,{handleUpgrade:upgrade});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width,height:830},isMobile:width<760,hasTouch:width<760});
    p.setDefaultTimeout(7000);
    const errors=[],sockets=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.on('websocket',ws=>{
      const params=new URL(ws.url()).searchParams;
      if(params.get('preview')==='1')sockets.push(ws);
    });
    const terms=Array.from({length:n},(_,i)=>({id:String(i+1),title:'Test session '+(i+1),agent:'codex',
      startedAt:1000+i,cols:110,rows:30,exited:null,status:'busy'}));
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms,consoles:[],live:[]}}));
    await p.goto(app.url);
    await p.waitForFunction(n=>booted&&state.terms.length===n,n);
    await p.evaluate(()=>{state.termsView='cards';select({kind:'terms'})});
    await p.waitForFunction(()=>minis.length>0);
    await run(p,sockets,terms);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await app.close()}
};
