'use strict';
const a=require('node:assert/strict');
module.exports=async(page,check)=>{
  const writes=[],cwd='D:/demo',file='src/'+'한글'.repeat(50)+'.rs';
  const view={root:cwd,branch:'main',review:{all:'sample'},nativeGit:true,backups:true,singleFileRestore:true,
    checkpoints:[{id:'manual',label:'수동 백업'}],checkpointFiles:[file,'keep.txt']};
  await page.route('**/api/git/target*',r=>r.fulfill({json:{cwd,revision:1}}));
  await page.route('**/api/git/review*',r=>r.fulfill({json:view}));
  await page.route('**/api/git/checkpoint/restore',r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true,file,removedCount:0}});
  });
  await page.evaluate(async cwd=>{
    const sel=state.sel,terms=state.terms;
    state.terms=[{id:42,startedAt:1,exited:null}];
    state.sel={kind:'term',id:42};
    try{await openSessionWorkspaceTool(cwd)}
    finally{state.sel=sel;state.terms=terms}
  },cwd);
  const open=page.locator('[data-gr-restore=manual]');
  await open.focus();await page.keyboard.press('Enter');
  const choose=page.locator('[data-sr-file]:enabled'),single=page.locator('[data-sr-mode=single]');
  await choose.waitFor();
  a.equal(await single.isEnabled(),false);
  await choose.focus();
  await page.keyboard.press('ArrowDown');
  a.equal(await choose.inputValue(),file);
  await check('[aria-label="체크포인트 복원"] .drw-body');
  await page.keyboard.press('Escape');
  await choose.waitFor({state:'hidden'});
  a.equal(writes.length,0);
  await open.click();
  await choose.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  a.equal(await page.evaluate(()=>document.activeElement.dataset.srMode),'single');
  await page.keyboard.press('Enter');
  await choose.waitFor({state:'hidden'});
  a.equal(writes.length,1);
  a.equal(writes[0].file,file);
  a.equal(writes[0].checkpointId,'manual');
  await page.keyboard.press('Escape');
};
