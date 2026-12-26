'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1280]){
      const p=await browser.newPage({viewport:{width,height:800}});
      p.setDefaultTimeout(5000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      let trees=0,files=0;
      await p.route('**/api/code/**',async r=>{
        const u=new URL(r.request().url()), root='D:/demo';
        const send=data=>r.fulfill({json:{ok:true,root,...data}});
        if(u.pathname==='/api/code/file'){
          files++;
          await new Promise(r=>setTimeout(r,200));
          return send({path:'src/a.js',abs:root+'/src/a.js',content:'original'});
        }
        if(!u.searchParams.get('dir'))return send({items:[{kind:'dir',path:'src',name:'src'}]});
        if(++trees===1)return send({ok:false,error:'temporary'});
        await new Promise(r=>setTimeout(r,350));
        return send({items:[{kind:'file',path:'src/a.js',name:'a.js'}]});
      });
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        const div=document.createElement('div');
        document.body.append(div);
        window.ctl=HUB_CODE.mount(div,{cwd:'D:/demo'});
      });
      const dir=p.locator('[data-cw-dir="src"]');
      await dir.evaluate(el=>el.click());
      await p.locator('[data-cw-retry]').evaluate(el=>el.click());
      await p.evaluate(()=>{
        const toggle=()=>document.querySelector('[data-cw-dir="src"]').click();
        toggle();toggle();
      });
      await p.locator('[data-cw-open="src/a.js"]').waitFor({state:'attached'});
      assert.equal(trees,2);
      await p.evaluate(async()=>{
        const open=()=>ctl.openFile('src/a.js');
        await Promise.all([open(),open()]);
        const ta=document.querySelector('[data-cw-host] textarea');
        ta.value='draft';
        ta.dispatchEvent(new Event('input',{bubbles:true}));
        await open();
        if(ta.value!=='draft'||!ctl.hasUnsaved())throw Error('lost draft');
        ctl.destroy();
      });
      assert.equal(files,1);
      assert.deepEqual(errors,[]);
      console.log('PASS',width,trees,files);
      await p.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
