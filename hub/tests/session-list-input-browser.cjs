'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for (const width of [390,1280]){
      const p=await b.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600});
      p.setDefaultTimeout(4500);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      const terms=[{id:'1',agent:'codex',status:'busy',startedAt:1000,exited:null}];
      const rows=[{sessionId:'match',title:'세션 기록',agent:'codex',mtime:Date.now()}];
      await p.route('**/api/recent?*',r=>r.fulfill({json:{sessions:rows}}));
      await p.route('**/api/overview*',r=>r.fulfill({json:{terms,consoles:[],live:[]}}));
      await p.goto(app.url);
      await p.waitForFunction(()=>booted && state.terms.length===1 && state.recent.length===1);
      await p.evaluate(()=>{
        select({kind:'terms'});
        window.row=document.querySelector('#termsBody .m-row-t');
        row.focus();
      });
      terms.push({...terms[0],id:'2',agent:'gemini'});
      await p.evaluate(()=>refreshOverview());
      assert.ok(await p.evaluate(()=>row===document.activeElement && row.isConnected));
      await p.click('[data-terms-tab=recent]');
      await p.evaluate(()=>{
        const inp=window.field=document.querySelector('#recFilter');
        inp.focus();
        inp.dispatchEvent(new CompositionEvent('compositionstart'));
        inp.value='세셔';
        inp.dispatchEvent(new InputEvent('input',{isComposing:true}));
      });
      terms.pop();
      rows.push({...rows[0],sessionId:'other',title:'자료'});
      await p.evaluate(()=>Promise.all([refreshOverview(),refreshRecent()]));
      const input=()=>p.evaluate(()=>[field===document.activeElement,field.value,state.recentQuery]);
      assert.deepEqual(await input(),[true,'세셔','']);
      await p.evaluate(()=>{
        field.value='세션';
        field.dispatchEvent(new CompositionEvent('compositionend',{data:'션'}));
      });
      assert.deepEqual(await input(),[true,'세션','세션']);
      const count=p.locator('[data-terms-tab=recent] .seg-cnt');
      assert.equal(await count.textContent(),'1');
      await p.keyboard.press('Home');
      await p.keyboard.press('Delete');
      assert.deepEqual(await input(),[true,'션','션']);
      await p.fill('#recFilter','');
      assert.equal(await count.textContent(),'2');
      rows.pop();
      await p.evaluate(()=>refreshRecent());
      await p.waitForFunction(()=>document.querySelector('[data-terms-tab=recent] .seg-cnt').textContent==='1');
      assert.deepEqual(await input(),[true,'','']);
      assert.deepEqual(errors,[]);
      console.log('PASS list focus, IME and live history',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
