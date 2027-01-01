'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const mode of ['stuck','slow','fast','invalid','auth','failed']){
      const mobile=mode!=='slow';
      const p=await b.newPage({viewport:{width:mobile?360:1280,height:800},isMobile:mobile,hasTouch:mobile});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(5000);
      await p.addInitScript(({mode,mobile})=>{
        window.HUB_RELAY=mobile;
        window.attempts=[];
        window.historyReads=0;
        const fetchPage=window.fetch;
        window.fetch=(path,opts)=>{
          if(String(path).startsWith('/api/transcript?'))historyReads++;
          if(!String(path).startsWith('/api/overview'))return fetchPage(path,opts);
          const n=attempts.push({signal:opts.signal});
          if(mode==='auth')return Promise.resolve(new Response('{}',{status:401}));
          if(mode==='failed')return Promise.resolve(new Response('{}',{status:503}));
          if(mode==='invalid' && n===1)return Promise.resolve(new Response('{}'));
          if(mode==='fast'||mode==='invalid')return fetchPage(path,opts);
          return new Promise(resolve=>attempts[n-1].finish=async title=>{
            const data=await (await fetchPage(path)).json();
            data.terms[0].title=data.rowRevision=title;
            resolve(Response.json(data));
          });
        };
      },{mode,mobile});
      await p.goto(app.url+'/?open=t:2&tab=chat');
      if(['stuck','slow'].includes(mode)){
        await p.waitForFunction(()=>attempts.length===2);
        assert.deepEqual(await p.evaluate(()=>attempts.map(p=>p.signal.aborted)),[mobile,false]);
        const win=Number(mode==='stuck');
        await p.evaluate(i=>attempts[i].finish('chosen'),win);
        await p.locator('#chatMsgsHost .turn-ux-foot[data-turn-gi="13"]:has-text("도구 12건")').first().waitFor();
        assert.equal(await p.evaluate(i=>attempts[i].signal.aborted,1-win),true);
        await p.evaluate(i=>attempts[i].finish('stale'),1-win);
        assert.deepEqual(await p.evaluate(()=>[state.terms[0].title,rowSnapshots.get('/api/overview')?.rowRevision,historyReads]),
          ['chosen',mobile?'chosen':undefined,1]);
      }else{
        await p.waitForFunction(()=>booted);
        assert.deepEqual(await p.evaluate(()=>[attempts.length,state.hubDown,state.hubAuthRequired]),
          [['failed','invalid'].includes(mode)?2:1,['auth','failed'].includes(mode),mode==='auth']);
      }
      assert.deepEqual(errors,[]);
      console.log('PASS opening overview',mode);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
