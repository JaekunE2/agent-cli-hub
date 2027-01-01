'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const task={id:'p1',title:'first',text:'확인',status:'doing',createdAt:new Date().toISOString(),messages:[]};
  let broken=false, relay='paused_user';
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},(url,req,res)=>{
    if(url.pathname==='/api/dots/relay/status') {
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({connection:{at:Date.now()},threads:[{taskId:task.id,state:relay}]}));
      return true;
    }
    if(url.pathname!=='/api/plugins/pickle')return false;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(broken?{}:{items:[task],sessions:{mode:'off',reqs:[]}}));
    return true;
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({serviceWorkers:'block',viewport:{width:390,height:680}});
    await p.route('**/*',r=>new URL(r.request().url()).origin===app.url?r.continue():r.abort());
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text().split('?')[0])});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(4800);
    await p.goto(app.url+'/?t=fixture');
    await p.waitForFunction(()=>booted);
    await p.evaluate(()=>{
      localStorage.setItem('pickle.float.sel','p1');
      const interval=window.setInterval;
      window.setInterval=(fn,ms,...args)=>{
        if(ms===20000)window.floatRefresh=fn;
        return interval(fn,ms,...args);
      };
    });
    await p.addScriptTag({path:process.env.HUB_PICKLE_TEST_UI||require.resolve('../plugins/pickle/ui.js')});
    for (const floating of [true,false]){
      relay='paused_user';
      if(floating)await p.click('.pkf-fab');
      else await p.evaluate(()=>{pkSel='p1';return viewPickle();});
      const input=p.locator(floating?'.pkf-in textarea':'#pkText');
      const tip=p.locator((floating?'#pkFloat':'.pk-head')+' [data-pk-relay]');
      await tip.filter({hasText:'@dots'}).waitFor();
      assert.ok(await tip.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await input.fill('작성 중인 초안');
      await input.evaluate(el=>{
        window.editing=el;
        el.setSelectionRange(1,4);
        el.dispatchEvent(new CompositionEvent('compositionstart'));
      });
      broken=true;
      await p.evaluate(f=>f?window.floatRefresh():viewPickle(true,true),floating);
      assert.ok(await input.isVisible());
      assert.ok(await input.evaluate(el=>window.editing===el&&el===document.activeElement));
      broken=false;
      relay='paused_delivery';
      const text=floating?'첫 답변':'다음 답변';
      task.messages.push({from:'pickle',text,at:Date.now()});
      await p.evaluate(f=>f?window.floatRefresh():viewPickle(true,true),floating);
      await tip.filter({hasText:'전달 확인 필요'}).waitFor();
      await p.locator(floating?'.pkf-log':'.pk-main .chat').getByText(text,{exact:false}).first().waitFor({state:'attached'});
      assert.deepEqual(await input.evaluate(el=>[window.editing===el,el===document.activeElement,el.value,el.selectionStart,el.selectionEnd]),[true,true,'작성 중인 초안',1,4]);
      if(floating)await p.click('#pkFloat [data-close]');
    }
    broken=true;
    await p.evaluate(()=>viewPickle());
    assert.match(await p.locator('#view .err').textContent(),/대화 목록/);
    assert.deepEqual(errors,[]);
    console.log('PASS Pickle · receive replies without replacing the active editor');
  }finally{await b.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
