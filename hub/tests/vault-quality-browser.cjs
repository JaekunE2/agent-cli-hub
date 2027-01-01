'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({serviceWorkers:'block'}),errors=[];
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push([m.text(),m.location().url])});
    const skills=['demo','guide'].map(name=>({name,enabled:true,hasSkillMd:true,targets:['codex']}));
    const rows=skills.map(({name},i)=>({name,group:name,path:name,hash:'abc',
      check:{engine:'merged',score:i?80:79,status:'passed',profiles:[],checks:[],missing:[],issues:[]}}));
    const env={ok:true,runner:'merged',cli:'codex',clis:{codex:true},threshold:80};
    const baseContent='---\nname: demo\n---';
    await p.route('**/api/vault**',r=>{
      const path=new URL(r.request().url()).pathname.split('/').pop();
      const b=r.request().postDataJSON()||{};
      if(path==='config')return r.fulfill({json:{ok:true,env:{...env,...b}}});
      if(path==='review'&&b.action==='auto-fix'&&!b.preview){
        assert.equal(b.save,true);
        assert.equal(b.proof,'abc');
        return r.fulfill({json:{ok:true,saved:true,backup:'fixture',before:72,check:{score:90}}});
      }
      const json={vault:{vaultDir:'mock',skills,clis:{}},env,batch:{job:{rows,runner:'merged'}},
        skill:{content:baseContent},review:b.preview?{proof:'abc',target:{agent:'codex'},preview:b.action}:
        {baseContent,answer:baseContent+'\nupdated'}}[path];
      return r.fulfill({json:{ok:true,...json}});
    });
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    for(const width of [1280,390]){
      await p.setViewportSize({width,height:844});
      await p.evaluate(()=>select({kind:'vault',tab:'skills'}));
      await p.locator('#vCheckSettings summary').focus();
      for(const key of ['Enter','Tab','ArrowUp','Escape'])await p.keyboard.press(key);
      await p.selectOption('[name=guide]','guide');
      await p.click('#vCheckForm button');
      await p.waitForFunction(()=>document.querySelector('[name=guide]')?.value==='guide'&&!document.querySelector('#vCheckSettings').open);
      await p.click('[data-quality] summary');
      await p.selectOption('[data-quality] select','low');
      await p.click('[data-result] summary');
      await p.click('[data-review-name=demo] [data-ai-review=auto-fix]');
      await p.click('[data-review-name] .primary');
      await p.getByText('자동 저장 완료',{exact:false}).first().waitFor();
      await p.click('[data-review-name=demo] [data-ai-review=fix]');
      assert.equal(await p.locator('[data-review-name] pre').innerText(),'fix');
      await p.click('[data-review-name] .primary');
      await p.click('[data-ai-report] button:has-text("편집기")');
      await p.waitForFunction(()=>document.querySelector('dialog textarea')?.value.endsWith('updated'));
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('[data-result]').count(),1);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      console.log(width,'OK');
      await p.reload();
      await p.waitForFunction(()=>booted);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
