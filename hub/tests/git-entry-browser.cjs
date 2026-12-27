'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
  for(const width of [320,390,1280]){
   const p=await b.newPage({viewport:{width,height:840},isMobile:width<600,hasTouch:width<600});
   const errors=[],calls=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/api/git/**',route=>{
    const req=route.request(),url=new URL(req.url());
    calls.push(req.method()+' '+url.pathname);
    return route.fulfill({json:{ok:true,cwd:'D:/demo',revision:0,root:'D:/demo',branch:'feature/chat',
     origin:{lab:true,base:'https://gitlab.com/demo/app'},commits:[{hash:'a'.repeat(40),short:'aaaaaaa'}],
     unstaged:[{path:'src/main.js',status:'M'}]}});
   });
   await p.route('**/api/sessions/*/folders',route=>route.fulfill({json:{referenceDirs:['D:/ref']}}));
   await p.goto(app.url);
   await p.waitForFunction(()=>booted&&state.terms.length);
   for(const id of ['1','2'])await p.evaluate(id=>select({kind:'term',id},'chat',true),id);
   const button=p.locator('#bar [data-session-git-open]');
   await button.waitFor();
   assert.equal(await button.count(),1);
   assert.equal(await p.locator('[data-session-verify]').count(),0);
   assert.deepEqual(calls,[]);
   await button.click();
   await p.waitForSelector('[data-gr-repo-pick]');
   await p.fill('[data-gr-commit-msg]','draft');
   const overflow=()=>p.evaluate(()=>[...document.querySelectorAll('#bar,.session-views,.drw-body,.pg-wrap')].some(e=>e.scrollWidth>e.clientWidth+1));
   assert.equal(await p.locator('[data-gr-tab=checkpoints],[data-gr-checks],[data-gr-cross-review],[data-isolate],[data-compare]').count(),0);
   for(const tab of ['graph','worktrees','changes']){
    if(tab==='worktrees') await p.click('[data-gr-tab=changes]');
    if(tab==='worktrees') await p.click('.pg-more summary');
    await p.click('[data-gr-tab='+tab+']');
    assert.equal(await overflow(),false,tab+' '+width);
   }
   assert.equal(await p.inputValue('[data-gr-commit-msg]'),'draft');
   assert.deepEqual(calls,['GET /api/git/target','GET /api/git/review']);
   await p.click('[data-gr-refresh]');
   await p.waitForSelector('[data-gr-refresh]:enabled');
   assert.deepEqual(calls.slice(2),calls.slice(0,2));
   await p.keyboard.press('Escape');
   await p.locator('[data-git-panel]').waitFor({state:'detached'});
   assert.deepEqual(errors,[]);
   console.log('PASS on-demand Git, tabs, draft, refresh',width);
  }
 }finally{await b.close();await app.close()}
})();
