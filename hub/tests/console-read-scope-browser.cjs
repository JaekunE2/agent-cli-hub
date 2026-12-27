'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage();
    p.setDefaultTimeout(5000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const sessionId='aaaaaaaa-bbbb-cccc-dddd-000000000003';
    await p.route('**/api/overview*',r=>r.fulfill({json:{terms:[],
      consoles:[{id:44,title:'external',pids:[44],visible:true}],
      live:[{pid:44,sessionId,agent:'codex',status:'busy',cwd:'D:/demo'}]}}));
    await p.goto(app.url);
    await p.waitForFunction(()=>typeof select==='function'&&state.consoles?.length);
    await p.evaluate(session=>{
      const next=window.fetch;
      window.reads=[];
      window.fetch=(path,init)=>{
        if(!String(path).includes('/api/console/'))return next(path,init);
        return new Promise((resolve,reject)=>{
          const req={signal:init.signal,done:false,reply:()=>{req.done=true; resolve(Response.json({ok:true,lines:['same']}));}};
          init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});
          if(init.method==='POST')window.sent=req;
          else reads.push(req);
        });
      };
      select({kind:'console',id:'44',session},'split');
    },sessionId);
    await p.locator('#chatMsgsHost .msg').first().waitFor();
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const initial=await p.evaluate(()=>{reads.forEach(r=>r.reply());return reads.length});
    await p.locator('#scr').filter({hasText:'same'}).waitFor();
    await p.evaluate(()=>{
      window.writes=0;
      new MutationObserver(list=>writes+=list.filter(m=>m.target.closest('#scr,#btnConFloatBottom,#inp,#btnSend,[data-key]')).length).observe(document.querySelector('#scr').closest('.full'),
        {attributes:true,subtree:true,childList:true});
    });
    await p.waitForFunction(n=>reads.length>n,initial);
    await p.evaluate(()=>reads.at(-1).reply());
    await p.waitForFunction(n=>reads.length>n+1,initial);
    const changed=await p.evaluate(()=>writes);
    const input=p.locator('#inp');
    if(!await input.isVisible())await p.click('#conDockToggle');
    await input.fill('draft');
    await input.press('Enter');
    await p.waitForFunction(()=>!!window.sent);
    const stopped=await p.evaluate(()=>{
      const pending=reads.filter(r=>!r.done);
      select({kind:'home'});
      sent.reply();
      return [pending.map(r=>r.signal.aborted),sent.signal.aborted];
    });
    assert.deepEqual([initial,changed,stopped,errors],[1,0,[[true],false],[]]);
    console.log('PASS split console shares reads, stable controls and independent send');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
