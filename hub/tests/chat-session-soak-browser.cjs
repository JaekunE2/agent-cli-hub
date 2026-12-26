'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu','--enable-precise-memory-info','--js-flags=--expose-gc']});
  try{
    const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:760}});
    const errors=[],samples=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(8000);
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const feed=p.locator('.chat-scroll');
    await p.locator('.chat-live-pre').waitFor();
    const open=id=>p.evaluate(id=>select({kind:'term',id},'chat'),id);
    await p.evaluate(()=>{
      window.frameGaps=[];
      let prev;
      requestAnimationFrame(function measure(t){
        if(prev) frameGaps.push(t-prev);
        prev=t;
        requestAnimationFrame(measure);
      });
    });
    const loops=Math.max(30,Number(process.env.HUB_SOAK_ROUNDS)||40);
    for(let i=1;i<=loops;i++){
      await open('1');
      await p.getByText('other',{exact:true}).waitFor();
      for(let j=0;j<50;j++)data.messages.push({role:'assistant',text:'응답 '+i+'-'+j+' '+'.'.repeat(256)});
      data.rev++;
      await open('2');
      await p.waitForFunction(n=>document.querySelector('.chat-scroll')?._chatTranscriptEnd===n,data.messages.length);
      if(i%10===0){
        await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const sample=await p.evaluate(()=>{
          gc();gc();
          return {heap:Math.round(performance.memory.usedJSHeapSize/1024),nodes:document.getElementsByTagName('*').length,
            cache:chatTranscriptCache.size,rows:document.querySelectorAll('.chat-scroll [data-gi]').length};
        });
        samples.push(sample);
        assert.ok(sample.cache<=12&&sample.rows<=320);
      }
    }
    const p95=await p.evaluate(()=>frameGaps.sort((a,b)=>a-b)[Math.floor(frameGaps.length*.95)]);
    console.log('frame p95 ms',p95);
    assert.ok(p95<150);
    assert.equal(await feed.count(),1);
    assert.deepEqual(errors,[]);
    console.log('session cycles',loops,'messages',data.messages.length,'samples',JSON.stringify(samples));
    const start=samples[1],end=samples.at(-1);
    assert.ok(end.nodes<=start.nodes+100);
    assert.ok(end.heap<start.heap+8192);
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
