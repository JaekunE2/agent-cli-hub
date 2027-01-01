'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const mobile=width<600;
      const p=await b.newPage({viewport:{width,height:800},isMobile:mobile,hasTouch:mobile});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(5400);
      await p.addInitScript(mobile=>{
        window.HUB_RELAY=mobile;
        const native=window.fetch;
        window.pages=[];
        window.fetch=(path,opts)=>{
          if(!String(path).startsWith('/api/transcript?')||!path.includes('000002&'))return native(path,opts);
          return new Promise(done=>pages.push({signal:opts.signal,finish:text=>done(Response.json({
            messages:[{role:'user',text:'start'},{role:'assistant',text}],total:2
          }))}));
        };
      },mobile);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const field=p.locator('[data-chat-prompt]:visible').first();
      await field.fill('내 초안');
      await p.waitForFunction(()=>pages.length===2);
      const win=Number(mobile);
      assert.deepEqual(await p.evaluate(()=>pages.map(p=>p.signal.aborted)),[mobile,false]);
      await p.evaluate(i=>pages[i].finish('fresh answer'),win);
      const host=p.locator('#chatMsgsHost');
      await host.getByText('fresh answer',{exact:true}).first().waitFor();
      assert.ok(await p.evaluate(i=>pages[i].signal.aborted,1-win));
      await p.evaluate(i=>pages[i].finish('stale answer'),1-win);
      assert.equal(await field.inputValue(),'내 초안');
      assert.equal(await p.evaluate(()=>pages.length),2);
      const open=id=>p.evaluate(id=>select({kind:'term',id},'chat'),id);
      await open('1');
      await host.getByText('other',{exact:true}).waitFor();
      await open('2');
      await host.getByText('fresh answer',{exact:true}).first().waitFor();
      await p.waitForFunction(()=>pages.length===3);
      await p.waitForTimeout(2350);
      assert.equal(await p.evaluate(()=>pages.length),3);
      await open('1');
      assert.ok(await p.evaluate(()=>pages[2].signal.aborted));
      await p.evaluate(()=>pages[2].finish('stale answer'));
      await host.getByText('other',{exact:true}).waitFor();
      assert.doesNotMatch(await host.innerText(),/stale answer/);
      assert.deepEqual(errors,[]);
      console.log('PASS opening history, draft, cached return and abort',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
