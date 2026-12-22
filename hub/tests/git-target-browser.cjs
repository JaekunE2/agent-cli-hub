'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const fixture=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try {
  const p=await browser.newPage({viewport:{width:360,height:820}});
  p.setDefaultTimeout(6500);
  let cwd='D:/start',revision=0;
  const writes=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/git/**',r=>{
    const req=r.request(),url=new URL(req.url()),b=req.postDataJSON();
    if(url.pathname==='/api/git/target') {
      if(b) { writes.push(b);cwd=b.reset?'D:/start':'D:/demo/repo';revision++; }
      return r.fulfill({json:{cwd,revision,shell:'D:/demo/repo/src'}});
    }
    if(b)writes.push(b);
    const root=url.searchParams.get('cwd');
    return r.fulfill({json:root==='D:/start'?{ok:false,error:'Git 저장소가 아닙니다.'}:
      {ok:true,root,branch:'feature',upstream:'origin/feature',pushTarget:'origin/feature',
      origin:null,commits:[{hash:'a'.repeat(40),short:'aaaaaaa'}]}});
  });
  await p.goto(fixture.url);
  await p.waitForFunction(()=>booted&&state.terms.length);
  await p.evaluate(async()=>{
    await select({kind:'term',id:'2'},'chat',true);
    window.openFolderPickerDialog=(start,cb)=>cb('D:/demo/repo/src');
    await mountGitReviewPanel(document.querySelector('#view'),{cwd:'D:/start',compact:true});
  });
  await p.click('.pg-target [data-pick]');
  await p.click('[data-gr-push]');
  await p.locator('.hub-confirm').getByText(/D:\/demo\/repo/).waitFor();
  await p.click('.hub-confirm [value=cancel]');
  assert.equal(writes.length,1);
  assert.equal(writes[0].cwd,'D:/demo/repo/src');
  await p.click('.pg-target [data-start]');
  await p.getByText('Git 저장소가 아닙니다.').waitFor();
  assert.equal(writes[1].reset,true);
  await p.getByRole('button',{name:/터미널 · D:/}).click();
  await p.waitForSelector('[data-gr-push]');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
  assert.deepEqual(errors,[]);
  console.log('PASS mobile non-Git start, picker, push destination, reset and shell hint');
 }finally{await browser.close();await fixture.close()}
})();
