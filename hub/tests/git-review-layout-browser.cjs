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
    return r.fulfill({json:{ok:true,root:'D:/demo',lazyTabs:new URL(r.request().url()).searchParams.get('view'),
     worktreeDetails:[{path:'D:/demo',branch:'dev',name:'demo',isMain:true,head:'123abcd'}],
     checkpoints:[{id:'manual',source:'manual',label:'manual'},{id:'turn',source:'turn',sessionId:'s',msgIndex:0,label:'chat'}],
     branch:'dev',pushTarget:'mirror/side',version:'v1',diff:'@@ -1 +1 @@\n-old\n+'+'line'.repeat(141),
     staged:[{status:'M',path:'file-1',added:17,removed:4}],unstaged:[{status:'M',path:'file-2'}],untracked:[{status:'?',path:'new-3'}]}});
   });
   await p.goto(app.url);
   await p.evaluate(()=>mountGitReviewPanel(document.querySelector('#view'),{cwd:'demo',compact:true}));
   await p.fill('[data-gr-commit-msg]','keep me');
   assert.match(await p.locator('[data-gr-file="file-1"] .diff-counts').innerText(),/\+17\s*−4/);
   await p.click('[data-gr-file="file-1"]');
   await p.locator('[data-gr-revert]:enabled').waitFor();
   await p.click('[data-gr-step="1"]');
   assert.match(await p.locator('[data-gr-diff-file]').textContent(),/file-2/);
   await p.click('[data-gr-hunk-act=revert]');
   await p.locator('dialog.hub-confirm').getByText(/백업한 뒤/).waitFor();
   await p.click('.hub-confirm [value=cancel]');
   assert.equal(writes.length,0);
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
   await p.evaluate(()=>mountGitReviewPanel(document.querySelector('#view'),{projectId:'p',cwd:'demo'}));
   await p.click('[data-gr-tab=changes] .seg-cnt');
   assert.equal(await p.evaluate(()=>document.activeElement.dataset.grFile),'file-1');
   assert.equal(await p.locator('[data-gr-graph]').count(),0);
   assert.equal(await p.locator('.pg-toolbar [role=tab]').count(),2);
   assert.equal(await p.locator('[data-gr-tab=checkpoints],[data-gr-save-ckpt],[data-gr-restore]').count(),0);
   await p.click('.pg-more summary');
   await p.click('[data-gr-tab=worktrees]');
   await p.waitForSelector('[data-gr-prune-safe]');
   assert.ok(await p.isDisabled('[data-gr-prune-safe]'));
   assert.equal(await p.locator('.pg-wt-row [title=HEAD]').innerText(),'123abcd');
   assert.equal(await p.locator('.pg-wt-row [data-gr-wt-rm]').count(),0);
   await p.evaluate(()=>openSessionWorkspaceTool('D:/demo'));
   await p.waitForSelector('[data-gr-ckpt-label]');
   for (const [id,count] of [['manual',1],['turn',3]]) {
    await p.click('[data-gr-restore='+id+']');
    const panel=p.locator('[role=dialog][aria-label="체크포인트 복원"]');
    assert.match(await panel.innerText(),/D:\/demo/);
    assert.equal(await panel.locator('[data-sr-mode]').count(),count);
    await panel.locator('[data-drw-close]').click();
   }
   assert.deepEqual(writes,[]);
   console.log('PASS git read and cancel',width);
   await p.close();
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
