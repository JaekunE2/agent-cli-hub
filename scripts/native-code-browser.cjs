'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
const {chromium}=require('../hub/node_modules/playwright');
module.exports=async({host,get,key},{id,dir})=>{
  fs.appendFileSync(p.join(dir,'other'),'로컬 편집 대상\n');
  const browser=await chromium.launch({args:['--disable-gpu']});
  async function check(relay){
    const base=relay?'https://example.test/h/chb-ui-test/':'http://127.0.0.1:'+host.port+'/';
    const {tab,problems}=await require('./native-surface-browser.cjs')({browser,base,relay,mobile:relay,get});
    tab.setDefaultTimeout(12000);
    try{
      await tab.goto(base+(relay?'':'?t='+key),{waitUntil:'domcontentloaded',timeout:20000});
      await tab.waitForFunction(()=>window.HUB_CODE?.open&&document.querySelector('#view')?.childElementCount);
      await tab.evaluate(async projectId=>{
        const drawer=openDrawer({title:'Git',width:760,bodyHTML:'<div data-check-git></div>'});
        await window.mountGitReviewPanel(drawer.querySelector('[data-check-git]'),{projectId,compact:true});
      },id);
      const name=relay?'new.txt':'other';
      const button=tab.locator('[data-check-git] [data-gr-edit="'+name+'"]').first();
      await tab.locator('[data-check-git] [data-gr-file]').first().waitFor({timeout:6000});
      if(!await button.count())console.log('Git editor availability',relay,
        await tab.locator('[data-check-git]').evaluate(node=>({
          rows:[...node.querySelectorAll('[data-gr-file]')].slice(0,10).map(e=>e.dataset.grFile),
          buttons:[...node.querySelectorAll('[data-gr-edit]')].slice(0,10).map(e=>e.dataset.grEdit)
        })));
      await button.click({timeout:5000});
      const hostEl=tab.locator('[data-cw-host]:visible').last(),area=hostEl.locator('[data-cw-ta]');
      await area.waitFor();
      await tab.waitForFunction(()=>[...document.querySelectorAll('[data-cw-ta]')].some(t=>t.value&&!t.disabled));
      a.equal(await area.inputValue(),fs.readFileSync(p.join(dir,name),'utf8').replace(/\r\n/g,'\n'));
      if(relay){
        a(!(await hostEl.textContent()).includes('hub-git/'));
        a(!(await hostEl.locator('[data-cw-change-root]').isVisible()));
      }
      const content='테스트 편집 '+name;
      await area.fill(content);
      const sent=tab.waitForResponse(r=>r.url().endsWith('/api/code/file')&&r.request().method()==='POST');
      await hostEl.locator('[data-cw-save]').click();
      a.equal((await sent).status(),200);
      a.equal(fs.readFileSync(p.join(dir,name),'utf8'),content);
      a.deepEqual([...problems],[]);
      console.log('PASS Git to editor and save',relay?'paired mobile':'desktop');
    }finally{if(problems.size)console.error([...problems]);await tab.context().close()}
  }
  try{
    const results=await Promise.allSettled([false,true].map(check));
    const failed=results.filter(r=>r.status==='rejected');
    if(failed.length)throw Error(failed.map(r=>r.reason.message.slice(0,430)).join('\n'));
  }finally{await browser.close()}
};
