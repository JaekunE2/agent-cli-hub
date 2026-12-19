'use strict';
const {chromium}=require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert=require('node:assert/strict');
const fixture=require('./browser-fixture');
(async()=>{
 const app=await fixture({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,390,1280]){
   const p=await browser.newPage({viewport:{width,height:800}});
   const writes=[];
   p.setDefaultTimeout(3500);
   await p.route('**/api/git/**',r=>{
    if(r.request().method()!=='GET')writes.push(r.request().url());
    return r.fulfill({json:{ok:true,branch:'dev',pushTarget:'mirror/side',diff:'+'+'line'.repeat(141),
     staged:[{status:'M',path:'file-1'}],unstaged:[{status:'M',path:'file-2'}],untracked:[{status:'?',path:'new-3'}]}});
   });
   await p.goto(app.url);
   await p.evaluate(()=>mountGitReviewPanel(document.querySelector('#view'),{cwd:'demo',compact:true}));
   await p.fill('[data-gr-commit-msg]','keep me');
   await p.click('[data-gr-file="file-1"]');
   await p.locator('[data-gr-revert]:enabled').waitFor();
   await p.click('[data-gr-step="1"]');
   assert.match(await p.locator('[data-gr-diff-file]').textContent(),/file-2/);
   await p.check('[data-gr-wrap]');
   assert.equal(await p.locator('.pg-diff-pre').evaluate(e=>getComputedStyle(e).whiteSpace),'pre-wrap');
   await p.click('[data-gr-step="1"]');
   await p.click('[data-gr-revert]');
   await p.locator('dialog.hub-confirm').getByText(/삭제합니다/).waitFor();
   await p.click('.hub-confirm [value=cancel]');
   await p.click('[data-gr-push]');
   await p.locator('dialog.hub-confirm').getByText(/mirror\/side/).waitFor();
   await p.click('.hub-confirm [value=cancel]');
   await p.click('[data-gr-refresh]');
   await p.locator('[data-gr-revert]:enabled').waitFor();
   assert.equal(await p.inputValue('[data-gr-commit-msg]'),'keep me');
   await p.evaluate(()=>mountGitReviewPanel(document.querySelector('#view'),{projectId:'p',cwd:'demo',memo:'v2.5.0 · 카드 B'}));
   await p.click('[data-gr-tab=changes] .seg-cnt');
   assert.equal(await p.evaluate(()=>document.activeElement.dataset.grFile),'file-1');
   assert.equal(await p.locator('[data-gr-graph]').count(),0);
   await p.click('[data-gr-tab=checkpoints]');
   const memo=p.locator('[data-gr-ckpt-label]');
   assert.equal(await memo.inputValue(),'v2.5.0 · 카드 B');
   await memo.fill('직접 메모');
   await p.click('[data-gr-tab=worktrees]');
   await p.waitForSelector('[data-gr-prune-safe]');
   assert.ok(await p.isDisabled('[data-gr-prune-safe]'));
   await p.click('[data-gr-tab=checkpoints]');
   assert.equal(await memo.inputValue(),'직접 메모');
   assert.deepEqual(writes,[]);
   console.log('PASS git read and cancel',width);
   await p.close();
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
