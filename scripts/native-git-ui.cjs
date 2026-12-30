'use strict';
const a=require('node:assert/strict');
const {chromium}=require('../hub/node_modules/playwright');
module.exports=async({host,get,key},data,term)=>{
  const {file,id}=data;
  const browser=await chromium.launch({args:['--disable-gpu']});
  async function check(relay){
    const base=relay?'https://example.test/h/chb-ui-test/':'http://127.0.0.1:'+host.port+'/';
    const {tab,problems}=await require('./native-surface-browser.cjs')({browser,base,relay,mobile:relay,get});
    tab.setDefaultTimeout(10000);
    const started=Date.now();
    let doc=0;
    tab.on('response',r=>{if(!doc&&r.request().isNavigationRequest())doc=Date.now()-started});
    try{
      await tab.goto(base+(relay?'':'?t='+key),{waitUntil:'domcontentloaded',timeout:15000});
      await tab.waitForFunction(()=>typeof mountGitReviewPanel==='function'&&document.querySelector('#view')?.childElementCount);
      console.log('Git cold start',relay?'paired':'local','HTML',doc,'ms, ready',Date.now()-started,'ms');
      await tab.evaluate(async projectId=>{
        const drawer=openDrawer({title:'Git',width:760,bodyHTML:'<div data-git-panel></div>'});
        await window.mountGitReviewPanel(drawer.querySelector('[data-git-panel]'),{projectId,compact:true});
      },id);
      const panel=tab.locator('[data-git-panel]').first();
      await panel.locator('[data-gr-file="'+file+'"][data-gr-staged="1"]').first().click();
      await panel.locator('[data-gr-diff-pre]').getByText('+two',{exact:true}).first().waitFor();
      await panel.locator('[data-gr-hunk-act=unstage]').first().waitFor();
      await panel.locator('[data-gr-tab=graph]').click();
      const first=panel.locator('[data-commit="0"]').first();
      await first.waitFor();
      a.equal(await first.getAttribute('aria-current'),'true');
      a.equal(await panel.locator('[data-commit]').count(),2);
      await first.click();
      await panel.locator('.pg-commit-files [data-index="0"]').click();
      await panel.locator('.pg-log-detail pre').filter({hasText:'+changed'}).waitFor();
      await panel.locator('[data-gr-tab=changes]').click();
      await panel.locator('[data-gr-file]').first().waitFor();
      a.equal(await panel.locator('[data-gr-ci]:visible,[data-gr-push]:visible').count(),0);
      a.equal(await panel.locator('[data-gr-commit]:visible').count(),1);
      await panel.locator('[data-gr-draft-msg]').click();
      await tab.waitForFunction(()=>document.querySelector('[data-gr-commit-msg]')?.value.includes('첫 작업'));
      await tab.goto(base+'?open=t:'+term.id+'&tab=chat'+(relay?'':'&t='+key),{waitUntil:'domcontentloaded',timeout:15000});
      await tab.locator('[data-session-git-open]').first().click();
      await panel.locator('[data-gr-file="'+file+'"][data-gr-staged="0"]').first().click();
      await panel.locator('[data-gr-diff-pre]').getByText('+three',{exact:true}).first().waitFor();
      await panel.locator('[data-gr-overlaps] .badge').filter({hasText:'수정 파일 겹침'}).waitFor();
      await panel.locator('[data-gr-tab=worktrees]').click();
      await panel.locator('.pg-wt-row').first().waitFor();
      a.equal(await panel.locator('[data-gr-wt-rm]').count(),0);
      await panel.locator('[data-gr-tab=changes]').click();
      if(!relay){
        const tools=panel.locator('[data-session-git]');
        await tools.locator('summary').click();
        await tools.locator('p').filter({hasText:'원격 조회만 가능'}).waitFor();
        a.equal(await tools.locator('[data-git-op="stash"]').count(),0);
      }
      a(!relay||!(await panel.textContent()).includes("hub-git/"));
      a.deepEqual([...problems],[]);
      console.log('PASS Git panel, staged patch, current commit, tab switch and live session button',relay?'mobile relay':'desktop');
    }finally{if(problems.size)console.error([...problems]);await tab.context().close()}
  }
  try{
    const results=await Promise.allSettled([false,true].map(check));
    for(const r of results)if(r.status==='rejected')throw r.reason;
  }finally{await browser.close()}
};
