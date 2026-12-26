'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const {app,data}=await require('./chat-session-fixture')();
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [390,1366]){
    const p=await b.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
    p.setDefaultTimeout(6000);
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    await p.addInitScript(()=>{
      window.HUB_RELAY=true;
      const real=window.fetch;
      window.probes=[];
      window.fetch=(url,opts)=>{
        const type=url.startsWith('/api/transcript/questions?')?'q':url.startsWith('/api/artifacts?')?'a':'';
        if(!type)return real(url,opts);
        return new Promise((resolve,reject)=>{
          const entry={type,reply:value=>resolve(Response.json(value))};
          probes.push(entry);
          opts?.signal?.addEventListener('abort',()=>{entry.aborted=true;reject(opts.signal.reason)},{once:true});
        });
      };
    });
    data.messages.splice(0,Infinity,...Array.from({length:130},(_,i)=>({role:i%2?'assistant':'user',text:(i%2?'reply ':'question ')+i})));
    data.messages.at(-1).text='[보고서](D:/out/demo.zip)';
    data.rev++;
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.locator('#chatLiveHost .msg-live').waitFor();
    await p.waitForFunction(()=>probes.some(r=>r.type==='a')&&probes.some(r=>r.type==='q'));
    const count=()=>p.evaluate(()=>['a','q'].map(k=>probes.filter(r=>r.type===k).length));
    for(let i=0;i<5;i++){
      data.messages.push({role:'assistant',text:'⚙ echo '+i});
      data.rev++;
      await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    }
    assert.deepEqual(await count(),[1,1]);
    await p.evaluate(()=>probes.find(r=>r.type==='a').reply({items:[]}));
    await p.waitForFunction(()=>probes.length>=3);
    assert.deepEqual(await count(),[2,1]);
    await p.evaluate(()=>probes.at(-1).reply({items:[{path:'D:/out/demo.zip',name:'demo.zip',kind:'file',ext:'zip'}]}));
    await p.locator('.chat-result-card').waitFor({state:'attached'});
    data.rev++;
    await p.evaluate(()=>document.querySelector('.chat-scroll')._triggerPoll());
    await p.waitForFunction(()=>probes.length>=4);
    assert.deepEqual(await count(),[3,1]);
    await p.evaluate(()=>select({kind:'term',id:'1'},'chat'));
    await p.getByText('other',{exact:true}).waitFor();
    assert.ok(await p.evaluate(()=>probes[3].aborted&&probes.find(r=>r.type==='q').aborted));
    assert.equal(await p.locator('.chat-result-card').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS preview refresh and cancellation',width);
    await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
