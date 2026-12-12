'use strict';
const assert = require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture=require('./browser-fixture');
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  const root='D:\\Work\\demo', path='main.js';
  const writes=[];
  const content='let x = 1;\nfirst\nlast\nlet x = 2;\n';
  try{
    for(const width of [320,390,560,768,1240]){
      const p=await browser.newPage({viewport:{width,height:844},isMobile:width<761,hasTouch:width<761});
      p.setDefaultTimeout(3500);
      await p.route('**/api/code/**',r=>{
        const type=new URL(r.request().url()).pathname.split('/').pop();
        if (r.request().method()!=='GET') writes.push(type);
        const data={tree:{root,items:[{name:path,path,kind:'file'}]},file:{root,path,abs:root+'\\'+path,content},search:{matches:[{file:path,text:'let x = 2;',line:4}]},find:{files:[path]}};
        return r.fulfill({json:{ok:true,...data[type]}});
      });
      await p.goto(app.url);
      await p.evaluate(cwd=>window.HUB_CODE.open({cwd}),root);
      await p.click('[data-cw-op=file]');
      await p.fill('.cw-path-dialog input','../invalid');
      assert.ok(await p.isDisabled('.cw-path-dialog [type=submit]'));
      await p.fill('.cw-path-dialog input','MAIN.js');
      await p.locator('#cwPathResult').getByText(/다른 이름/).waitFor();
      await p.fill('.cw-path-dialog input','new.js');
      await p.locator('.cw-path-dialog [type=submit]:enabled').waitFor();
      await p.click('.cw-path-dialog [type=button]');
      await p.click('[data-cw-quick-open]');
      assert.equal(await p.inputValue('#cmdkIn'),'');
      await p.fill('#cmdkIn','main');
      await p.click('[data-cmdk-mode]');
      assert.equal(await p.inputValue('#cmdkIn'),'main');
      await p.press('#cmdkIn','Escape');
      await p.click('.cw-file');
      const editor=p.locator('.cw-ta:enabled');
      await editor.waitFor();
      const box=await editor.boundingBox();
      if(width===390) assert.ok(box.width>=300 && box.height>=450, JSON.stringify(box));
      await p.click('[data-cw-find-btn]');
      await p.fill('[data-cw-find-query]','let');
      await p.press('[data-cw-find-query]','Enter');
      assert.equal(await editor.evaluate(x=>x.selectionStart),0);
      await p.click('[data-cw-find-dir=next]');
      assert.equal(await editor.evaluate(x=>x.selectionStart),content.lastIndexOf('let'));
      await editor.press('Escape');
      assert.equal(await p.isVisible('[data-cw-find]'),false);
      assert.equal(await editor.inputValue(),content);
      if(await p.isVisible('[data-cw-files]'))await p.click('[data-cw-files]');
      await p.click('[data-cw-tab=search]');
      await p.fill('[data-cw-q]','let');
      await p.press('[data-cw-q]','Enter');
      await p.click('[data-cw-hit-file]');
      await p.locator('[data-cw-line-badge]:visible').waitFor();
      assert.equal(await editor.evaluate(x=>x.selectionStart),content.lastIndexOf('let'));
      assert.deepEqual(writes,[]);
      console.log('PASS editor',width,box.width,box.height);
      await p.close();
    }
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
