'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const {app}=await require('./chat-session-fixture')();
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:width===320?530:760},isMobile:width===320,hasTouch:width===320});
      p.setDefaultTimeout(6000);
      const errors=[],calls=[],root='D:\\demo';
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/term/send',r=>{errors.push('send');return r.abort()});
      await p.route('**/api/code/**',r=>{
        const u=new URL(r.request().url()),path=u.searchParams.get('path');
        if(u.pathname.endsWith('/file'))calls.push([r.request().method(),u.searchParams.get('cwd'),path]);
        return r.fulfill({json:{ok:true,root,path,abs:root+'\\src\\a.js',items:[],content:'one\ntwo\nthree'}});
      });
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const input=p.locator('[data-chat-prompt]:visible').first(),btn=p.locator('[data-paste-location]:visible');
      const paste=text=>input.evaluate((el,value)=>{
        const data=new DataTransfer();
        data.setData('text/plain',value);
        el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true}));
        el.value=value;
        el.dispatchEvent(new Event('input',{bubbles:true}));
      },text);
      await paste('Error: bad\n../escape.ts:2:4\nD:\\other\\file.js:2:4');
      assert.equal(await btn.count(),0);
      await paste('file.js(1,1): error TS123');
      assert.equal(await btn.count(),1);
      await p.evaluate(()=>state.terms.find(t=>t.id==='2').startedAt++);
      await btn.click();
      assert.equal(await p.locator('[data-cw-drawer-mount]').count(),0);
      const log='Error: example\nat run (D:\\demo\\src\\a.js:2:2)'+(width===320?'':'\nsrc/a.js(3,1): error TS0001');
      await paste(log);
      assert.deepEqual(calls,[]);
      await btn.click();
      if(width!==320)await p.getByRole('menuitem',{name:'src/a.js:2:2'}).click();
      await p.locator('[data-cw-line-badge]').getByText('L2',{exact:true}).waitFor();
      assert.equal(await p.locator('[data-cw-ta]').evaluate(e=>e.selectionStart),5);
      if(width!==320) {
        const steps=p.locator('[data-cw-steps]');
        await steps.filter({hasText:'1 / 2'}).waitFor();
        await steps.locator('[data-cw-step="1"]').click();
        await steps.filter({hasText:'2 / 2'}).waitFor();
        assert.equal(await p.locator('[data-cw-ta]').evaluate(e=>e.selectionStart),8);
      }
      assert.equal(await input.inputValue(),log);
      assert.deepEqual(calls,[['GET',root,'src/a.js']]);
      assert.deepEqual(errors,[]);
      console.log('PASS debug draft',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
