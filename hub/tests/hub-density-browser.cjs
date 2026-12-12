'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const tasks=Array.from({length:42},(_,i)=>({id:'t'+i,stage:i?'done':'doing',title:'Task '+i,
    detail:'Detailed instructions '+i,after:[]}));
  const p={id:'dense',name:'Project',agent:'codex',cwd:'D:/demo',tasks,termIds:[]};
  let reads=0;
  const f=await require('./browser-fixture')({list:()=>[p],hidden:()=>new Set(),
    tokenSummary:()=>({}),allSubChats:()=>({})},(url,req,res)=>{
    if(url.pathname!=='/api/transcript/questions')return;
    reads++;
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({ok:true,total:7002,questions:Array.from({length:464},(_,gi)=>({gi,text:'q'+gi}))}));
    return true;
  });
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.goto(f.url+'/#projects:dense:board');
    const cards=page.locator('.pj-board .pj-task');
    await cards.first().waitFor({state:'attached'});
    assert.equal(await cards.count(),42);
    assert.equal(await page.locator('.pj-board .is-collapsed').count(),41);
    const btn=page.locator('[data-toggle-collapse="t2"]');
    await btn.click();
    await page.reload();
    await btn.waitFor({state:'attached'});
    assert.equal(await btn.getAttribute('aria-expanded'),'true');
    const dots=await page.evaluate(async()=>{
      const host=document.createElement('div');
      host.className='chat-shell';
      host.innerHTML='<div class="msg user" data-gi="463"></div>';
      document.body.append(host);
      const sync=total=>window.HUB_UX.syncQuestionRail(host,host,{sid:'density',total});
      await Promise.all([sync(7002),sync(7002)]);
      for(let i=0;i<20;i++)await sync(7002+i);
      return host.querySelectorAll('.chat-q-dot').length;
    });
    assert.equal(dots,20);
    assert.equal(reads,1);
    assert.deepEqual(errors,[]);
    console.log('PASS 42 cards, saved expansion, 464 questions, 22 updates with one read');
  }finally{await browser.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
