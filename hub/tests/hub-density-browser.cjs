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
      const localQuestions = [0,2,4].map(gi=>({gi,text:'short '+gi}));
      await window.HUB_UX.syncQuestionRail(host,host,{sid:'short',total:5,localQuestions});
      if (host.querySelectorAll('.chat-q-dot').length!==3) throw Error('missing local questions');
      const sync=total=>window.HUB_UX.syncQuestionRail(host,host,{sid:'density',total});
      await Promise.all([sync(7002),sync(7002)]);
      for(let i=0;i<20;i++)await sync(7002+i);
      return host.querySelectorAll('.chat-q-dot').length;
    });
    assert.equal(dots,20);
    assert.equal(reads,1);
    await checkQuestionJumps(browser,f,errors);
    assert.deepEqual(errors,[]);
    console.log('PASS 42 cards, saved expansion, 464 questions, 22 updates with one read');
  }finally{await browser.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

async function checkQuestionJumps(browser,f,errors) {
   const p = await browser.newPage();
   p.setDefaultTimeout(6000);
   p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>localStorage.setItem('ach-style','sakuga'));
   await p.goto(f.url+'/#home');
   await p.waitForFunction(()=>window.hubSakuga?.enabled() && booted && state.terms.length);
   await p.locator('#side [data-key="calendar"]').click();
   await p.waitForFunction(()=>document.querySelector('#side .sel[data-key="calendar"]')?.getAnimations().some(a=>a.id==='sk-selected'));
   const messages = Array.from({length:928},(_,i)=>({role:i%2?'assistant':'user',text:'Msg '+i}));
   await p.route('**/api/transcript**',r=>{
     const u = new URL(r.request().url());
     const base = Math.max(0,928-Number(u.searchParams.get('limit')||928));
     return r.fulfill({json:u.pathname.endsWith('/questions')
       ? {ok:true,total:928,questions:messages.flatMap((m,gi)=>gi%2?[]:[{gi,text:m.text}])}
       : {base,total:928,size:928,messages:messages.slice(base)}});
   });
   await p.evaluate(()=>{
     const t = state.terms[0];
     t.sessionId = 'aaaaaaaa-bbbb-cccc-dddd-000000000001';
     select({kind:'term',id:t.id},'chat');
     const animate = Element.prototype.animate;
     window.arrivals = [];
     window.ink = [];
     Element.prototype.animate = function(k,o){
       if(this.matches('.sk-ink-scroll,.sk-ink-hit') && this.closest('.chat-shell') &&
          this.querySelector('svg path') && this.offsetHeight && getComputedStyle(this).pointerEvents==='none')
         ink.push(this.className);
       if(o.id==='sk-arrive') arrivals.push(Number(this.closest('.msg').dataset.gi));
       return animate.call(this,k,o);
     };
   });
   await p.waitForSelector('.chat-q-dot',{state:'attached'});
   for(const n of [4,0,17]){
     await p.locator('.chat-q-rail').evaluate(e=>e.classList.add('visible'));
     const d = p.locator('.chat-q-dot').nth(n);
     const gi = 2*Number(await d.getAttribute('data-q-idx'));
     const r = await d.boundingBox();
     await p.mouse.click(r.x+r.width/2,r.y+r.height/2);
     await p.waitForFunction(i=>arrivals.at(-1)===i,gi);
     assert.deepEqual(await p.evaluate(()=>ink.splice(0)),['sk-ink-scroll','sk-ink-hit']);
     await p.locator('.sk-ink-scroll,.sk-ink-hit').first().waitFor({state:'detached'});
     const offset = await p.evaluate(i=>{
       const el = document.querySelector('.msg[data-gi="'+i+'"]');
       return el.getBoundingClientRect().top-el.closest('.chat-shell').getBoundingClientRect().top;
     },gi);
     assert.ok(Math.abs(offset)<3);
   }
}
