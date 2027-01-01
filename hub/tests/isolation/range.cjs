'use strict';
const a=require('node:assert/strict');
module.exports=async page=>{
  const calls=[],file='src/demo.rs';
  const review={ok:true,root:'D:/demo',branch:'main',review:{all:'sample'},nativeGit:true,
    ranges:true,backups:true,commits:[{hash:'a'.repeat(40)}],staged:[],untracked:[],
    unstaged:[{path:file,status:'M',seal:'sample'}]};
  await page.route('**/api/git/review*',r=>r.fulfill({json:review}));
  await page.route('**/api/git/diff*',r=>r.fulfill({json:{version:'diff1',diff:'@@ -1 +1 @@\n-before\n+after\n'}}));
  await page.route('**/api/git/range',r=>{
    calls.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true}});
  });
  await page.evaluate(async()=>{
    const d=openDrawer({title:'Git',width:760,bodyHTML:'<div data-git-panel></div>'});
    await mountGitReviewPanel(d.querySelector('[data-git-panel]'),{projectId:'example',compact:true});
  });
  const panel=page.locator('[data-git-panel]');
  await panel.locator('[data-gr-file]').first().click();
  const revert=panel.locator('[data-gr-hunk-act=revert]').first();
  await revert.click();
  const dialog=page.locator('dialog.hub-confirm');
  await dialog.getByText(/백업한 뒤/).waitFor();
  a.equal(await revert.isDisabled(),true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  a.deepEqual(calls,[]);
  await revert.click();
  const sent=page.waitForResponse(r=>r.url().endsWith('/api/git/range'));
  await dialog.locator('[value=ok]').click();
  await sent;
  a.equal(calls.length,1);
  a.equal(calls[0].file,file);
  a.equal(calls[0].action,'revert');
  a.equal(calls[0].expectedFile,'sample');
  a.equal(calls[0].version,'diff1');
};
