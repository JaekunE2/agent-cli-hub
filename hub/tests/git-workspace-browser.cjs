'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await b.newPage({viewport:{width:390,height:820}});
  p.setDefaultTimeout(6000);
  const writes=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/git/**',r=>{
    if(r.request().method()==='POST')writes.push(r.request().postDataJSON());
    return r.fulfill({json:{ok:true,branch:'main',root:'demo',origin:null,shared:1,count:1,
      unstaged:[{status:'M',path:'demo.js'}],commits:[{hash:'a'.repeat(40),short:'aaa'}]}});
  });
  await p.goto(f.url);
  await p.waitForFunction(()=>booted&&state.terms.length);
  await p.evaluate(()=>openNewTermDrawer('D:/demo',null,'codex'));
  await p.waitForSelector('#nWorktreeTip:visible');
  assert.equal(await p.isChecked('#nWorktree'),false);
  await p.check('#nWorktree');
  assert(!await p.isVisible('#nWorktreeTip'));
  await p.keyboard.press('Escape');
  await p.evaluate(async()=>{
    await select({kind:'term',id:'2'},'chat',true);
    const cwd=state.terms.find(t=>t.id==='2').cwd;
    await mountGitReviewPanel(document.querySelector('#view'),{cwd,repoDirs:[cwd,'D:/reference'],compact:true});
  });
  await p.click('[data-gr-stage]');
  assert.equal(writes.length,0);
  await p.check('[data-gr-share]');
  await p.click('[data-gr-stage]');
  await p.waitForSelector('[data-gr-share]:not(:checked)');
  assert.equal(writes[0].ownerTerm,'2');
  assert.equal(writes[0].sharedConfirmed,true);
  await p.selectOption('[data-gr-repo-pick]','D:/reference');
  await p.waitForSelector('[data-gr-stage]:disabled');
  assert.equal(await p.locator('[data-session-git]').count(),0);
  assert.equal(writes.length,1);
  assert.deepEqual(errors,[]);
  console.log('PASS worktree suggestion, shared approval and read-only reference');
 } finally {await b.close();await f.close()}
})();
