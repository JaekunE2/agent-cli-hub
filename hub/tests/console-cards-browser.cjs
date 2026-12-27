'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:780},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/overview*',r=>{
        const consoles=Array.from({length:32},(_,i)=>({id:i+1,pids:[i+1],visible:true}));
        const live=consoles.map(({id})=>({pid:id,sessionId:'sim-'+id,agent:'codex',status:'idle'}));
        return r.fulfill({json:{consoles,live,terms:[]}});
      });
      await p.goto(app.url);
      await p.waitForFunction(()=>booted&&state.consoles.length===32);
      await p.evaluate(()=>{
        window.reads=[];
        const real=window.fetch;
        window.fetch=(url,opts)=>{
          if(!String(url).includes('/api/console/read?'))return real(url,opts);
          const id=new URL(url,location.href).searchParams.get('pid');
          return new Promise((resolve,reject)=>{
            reads.push({id,signal:opts.signal});
            opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true});
            if(reads.length>1&&!window.hold)resolve(Response.json({ok:true,lines:['ready '+id]}));
          });
        };
        state.termsView='cards';
        select({kind:'terms'});
      });
      const cards=p.locator('#termsBody .card[data-id]');
      await cards.nth(1).filter({hasText:'ready'}).waitFor();
      const last=await cards.last().getAttribute('data-id');
      assert.ok(await p.evaluate(id=>!reads.some(r=>r.id===id),last));
      await cards.last().scrollIntoViewIfNeeded();
      await cards.last().filter({hasText:'ready'}).waitFor();
      await p.waitForFunction(()=>reads[0].signal.aborted);
      await p.evaluate(()=>{window.hold=true});
      await cards.first().scrollIntoViewIfNeeded();
      await p.waitForFunction(()=>reads.filter(r=>r.id===reads[0].id).length===2);
      const n=await p.evaluate(()=>reads.length);
      await p.click('[data-tview-mode=list]');
      assert.ok(await p.evaluate(()=>reads.at(-1).signal.aborted));
      await p.waitForTimeout(2100);
      assert.equal(await p.evaluate(()=>reads.length),n);
      assert.deepEqual(errors,[]);
      console.log('PASS viewport, stalled read, scroll and list',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
